import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const kube = (...args) => execFileSync("kubectl", [
  "--kubeconfig", "experiments/workerd/kind/.alchemy/kind.yaml",
  "--context", "kind-planner-workerd-lab", ...args,
], { encoding: "utf8" }).trim();
const apps = [
  { name: "bun", deployment: "planner-bun", port: 30689 },
  { name: "workerd", deployment: "plannerlab-bench-plannernodes", port: 30688 },
];
const page = readFileSync("tmp/workerd-tools/page.html", "utf8");
const notes = "/api/notes";
// A Service chooses endpoints per TCP connection. Reconnect each time so
// even a single sequential client exercises the whole pool.
const call = (app, path, method = "GET", payload) => new Promise((resolve, reject) => {
  const req = request({
    host: "127.0.0.1", port: app.port, path, method, agent: false,
    headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10000),
  }, res => {
    let body = "";
    res.setEncoding("utf8");
    res.on("data", chunk => { body += chunk; });
    res.on("error", reject);
    res.on("end", () => res.statusCode === 200 ? resolve(body)
      : reject(Error(`${app.name} ${path}: ${res.statusCode} ${body.slice(0, 100)}`)));
  });
  req.on("error", reject);
  req.end(JSON.stringify(payload));
});
const list = async app => JSON.parse(await call(app, notes));
const ready = async app => {
  kube("rollout", "status", `deployment/${app.deployment}`, "--timeout=120s");
  for (let i = 0; i < 60; i++) {
    try {
      if (app.name === "bun") await call(app, "/api/health/ready");
      return await list(app);
    } catch (error) {
      if (i === 59) throw error;
      await delay(500);
    }
  }
};
const seed = async app => {
  const rows = await ready(app);
  assert.ok(rows.length <= 32 && rows.every(row => /^lab-\d\d$/.test(row.name)));
  for (let i = 0; i < 32; i++) {
    const name = `lab-${String(i).padStart(2, "0")}`;
    if (!rows.some(row => row.name === name)) {
      await call(app, notes, "POST", { name, description: "x".repeat(128) });
    }
  }
  app.ids = (await list(app)).map(row => row.id);
  assert.equal(app.ids.length, 32);
  assert.equal(new Set(app.ids).size, 32);
};
const measure = async (app, replicas, round, workload, concurrency) => {
  const timings = [];
  const run = async count => {
    const start = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async (_, lane) => {
      for (let i = lane; i < count; i += concurrency) {
        const id = app.ids[i % 32];
        const description = `${replicas}-${round}-${concurrency}-${i}`.padEnd(128, ".");
        const t = performance.now();
        const body = workload === "patch"
          ? await call(app, `${notes}/${id}`, "PATCH", { description })
          : await call(app, workload === "page" ? "/notes" : notes);
        timings.push(performance.now() - t);
        if (workload === "page") assert.equal(body, page);
        if (workload === "list") assert.deepEqual(JSON.parse(body).map(row => row.id), app.ids);
        if (workload === "patch") {
          const row = JSON.parse(body);
          assert.equal(row.id, id);
          assert.equal(row.description, description);
        }
      }
    }));
    return performance.now() - start;
  };
  await run(32);
  timings.length = 0;
  const elapsed = await run(256);
  timings.sort((a, b) => a - b);
  const p = q => timings[Math.ceil(q * timings.length) - 1].toFixed(3);
  console.log([round, `${app.name}-${replicas}${expanded ? "-expanded" : postgres ? "-pg" : ""}`, workload, concurrency, p(.5), p(.95),
    Math.round(timings.length * 1000 / elapsed)].join(","));
};

const scale = (app, replicas) => kube("scale", `deployment/${app.deployment}`, `--replicas=${replicas}`);
const expanded = process.argv.includes("--expanded");
const postgres = process.argv.includes("--postgres");
const budget = (app, replicas) => kube("set", "resources", `deployment/${app.deployment}`,
  "--requests=cpu=100m,memory=64Mi",
  `--limits=cpu=${replicas === 1 || expanded ? "1" : "333m"},memory=${768 / replicas}Mi`);
console.log("round,host,workload,concurrency,p50_ms,p95_ms,rps");
try {
  for (const replicas of expanded || postgres ? [3] : [1, 3]) {
    for (const app of apps) {
      budget(app, replicas);
      await ready(app);
      scale(app, replicas);
      await ready(app);
      if (replicas === 1 || expanded || postgres) await seed(app);
      assert.equal(kube("get", "deployment", app.deployment, "-o", "jsonpath={.status.readyReplicas}"), String(replicas));
    }
    const since = new Date().toISOString();
    if (postgres) assert.deepEqual(apps[0].ids, apps[1].ids, "Both hosts must use the same Postgres rows");
    for (let round = 0; round < 3; round++) {
      for (const concurrency of [1, 8]) {
        for (const workload of ["page", "list", "patch"]) {
          for (const app of round % 2 ? apps.toReversed() : apps) {
            await measure(app, replicas, round, workload, concurrency);
          }
        }
      }
    }
    for (const app of apps) {
      const pods = kube("get", "pods", "--field-selector=status.phase=Running", "-l", `app.kubernetes.io/name=${app.deployment}`,
        "-o", "name").split("\n");
      assert.equal(pods.length, replicas);
      for (const pod of pods) {
        const logs = kube("logs", pod, `--since-time=${since}`);
        const hits = logs.split("\n").filter(line => line.includes("/notes")).length;
        console.error(`${pod}: ${hits} logged Notes requests`);
        assert.ok(hits > 0);
      }
    }
  }
  const worker = apps[1];
  const before = await list(worker);
  scale(worker, 0);
  kube("wait", "--for=delete", "pod", "-l", `app.kubernetes.io/name=${worker.deployment}`, "--timeout=120s");
  scale(worker, 1);
  assert.deepEqual(await ready(worker), before);
  console.error("Verified all 32 notes after replacing every workerd pod.");
} finally {
  for (const app of apps) {
    scale(app, 1);
    budget(app, 1);
  }
  for (const app of apps) await ready(app);
}
