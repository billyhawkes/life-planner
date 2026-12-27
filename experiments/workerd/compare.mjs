// Independent Node load generator. Only writes to disposable local stores it creates.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { Miniflare } from "../../tmp/workerd-tools/node_modules/miniflare/dist/src/index.js";

const page = readFileSync("tmp/workerd-tools/page.html", "utf8");
const state = mkdtempSync("tmp/workerd-tools/d1-");
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const network = `planner-test-${process.pid}`;
const password = crypto.randomUUID();
const pg = `${network}-pg`;
const container = `${network}-app`;
const apps = [];
const startWorker = async () => {
  const mf = new Miniflare({
    host: "127.0.0.1", port: 0, modules: true,
    scriptPath: "tmp/workerd-tools/worker.mjs",
    compatibilityDate: "2026-07-01",
    bindings: { PAGE: page },
    assets: { directory: "dist/client", binding: "ASSETS",
      routerConfig: { invoke_user_worker_ahead_of_assets: true, has_user_worker: true } },
    d1Databases: ["DB"], d1Persist: state,
  });
  try {
    const db = await mf.getD1Database("DB");
    await db.prepare(`CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
      description TEXT NOT NULL DEFAULT '')`).run();
    return { name: "workerd", origin: (await mf.ready).origin, stop: () => mf.dispose() };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
};

const request = async (app, path, method = "GET", payload, expected = 200) => {
  const res = await fetch(app.origin + path, {
    method, redirect: "error", signal: AbortSignal.timeout(5000),
    headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  const body = await res.text();
  assert.equal(res.status, expected, `${app.name} ${path}: ${res.status} ${body.slice(0, 300)}`);
  return body;
};
const notes = "/api/notes";
const check = async (app) => {
  assert.equal(await request(app, "/notes"), page);
  assert.equal(await request(app, "/planner-ui.js"), readFileSync("dist/client/planner-ui.js", "utf8"));
  assert.deepEqual(JSON.parse(await request(app, notes)), []);
  const note = { name: "Test", description: "Markdown **content**" };
  const { id } = JSON.parse(await request(app, notes, "POST", note));
  const path = `${notes}/${id}`;
  await request(app, path, "PUT", { ...note, name: "Edited" });
  await request(app, path, "PATCH", { description: "Saved" });
  if (app.name === "workerd") {
    await app.stop();
    Object.assign(app, await startWorker());
  }
  assert.deepEqual(JSON.parse(await request(app, notes)), [{ id, name: "Edited", description: "Saved" }]);
  await request(app, path, "DELETE", undefined, 204);
  await request(app, path, "DELETE", undefined, 404);
  await request(app, notes, "POST", { ...note, name: " " }, 400);
  app.ids = [];
  for (let i = 0; i < 32; i++) {
    const row = await request(app, notes, "POST", { name: `Note ${i}`, description: "x".repeat(128) });
    app.ids.push(JSON.parse(row).id);
  }
  assert.equal(new Set(app.ids).size, 32);
  console.log(`${app.name}: checks passed`);
};

const measure = async (app, workload, concurrency, round) => {
  const samples = [];
  const run = async (count) => {
    const start = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async (_, lane) => {
      for (let i = lane; i < count; i += concurrency) {
        const t = performance.now();
        const body = workload === "patch"
          ? await request(app, `${notes}/${app.ids[i % 32]}`, "PATCH", { description: String(i).padEnd(128, ".") })
          : await request(app, workload === "page" ? "/notes" : notes);
        samples.push(performance.now() - t);
        if (workload === "list") assert.equal(JSON.parse(body).length, 32);
        if (workload === "patch") assert.equal(JSON.parse(body).id, app.ids[i % 32]);
        if (workload === "page") assert.equal(body, page);
      }
    }));
    return performance.now() - start;
  };
  await run(64);
  samples.length = 0;
  const elapsed = await run(512);
  samples.sort((a, b) => a - b);
  const percentile = (p) => samples[Math.ceil(p * samples.length) - 1].toFixed(3);
  console.log([round, app.name, workload, concurrency, percentile(.5), percentile(.95),
    Math.round(samples.length * 1000 / elapsed)].join(","));
};

const waitFor = async (ready) => {
  for (let i = 0; i < 100; i++) {
    if (await ready()) return;
    await delay(100);
  }
  throw Error("Benchmark server failed to become ready");
};
const port = (name, internal) => docker("port", name, String(internal)).split(":").at(-1);
const remove = (name) => docker("rm", "-fv", name);
const freePort = async () => {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  listener.close();
  await once(listener, "close");
  return port;
};
const cleanup = [() => rmSync(state, { recursive: true, force: true })];
try {
  apps.push(await startWorker());
  cleanup.push(() => apps[0].stop());
  await check(apps[0]);
  docker("network", "create", network);
  cleanup.push(() => docker("network", "rm", network));
  docker("run", "-d", "--network", network, "--name", pg, "-p", "127.0.0.1::5432",
    "-e", `POSTGRES_PASSWORD=${password}`, "postgres:18");
  cleanup.push(() => remove(pg));
  await waitFor(() => {
    try { return docker("exec", pg, "pg_isready", "-h", "127.0.0.1").includes("accepting"); }
    catch { return false; }
  });
  const url = (host, db) => `postgres://postgres:${password}@${host}/${db}`;
  for (const db of ["native", "container"]) docker("exec", pg, "createdb", "-U", "postgres", db);
  docker("run", "-d", "--network", network, "--name", container, "-p", "127.0.0.1::3000",
    "-e", `DATABASE_URL=${url(pg, "container")}`, "life-planner:workerd-baseline");
  cleanup.push(() => remove(container));
  apps.push({ name: "docker", origin: `http://127.0.0.1:${port(container, 3000)}` });
  const nativePort = await freePort();
  const native = spawn("./planner", [], { stdio: ["ignore", "ignore", "inherit"], env: {
    NODE_ENV: "production", TZ: "America/New_York", PORT: String(nativePort), ASSETS_ENABLED: "false",
    DATABASE_URL: url(`127.0.0.1:${port(pg, 5432)}`, "native"),
  } });
  cleanup.push(async () => {
    if (native.exitCode === null && native.kill("SIGKILL")) await once(native, "exit");
  });
  apps.push({ name: "native", origin: `http://127.0.0.1:${nativePort}` });
  for (const app of apps.slice(1)) {
    await waitFor(async () => {
      assert.equal(native.exitCode, null);
      return fetch(app.origin + "/api/health/ready").then(r => r.ok, () => false);
    });
    await check(app);
  }
  console.log("round,host,workload,concurrency,p50_ms,p95_ms,rps");
  for (let round = 0; round < 3; round++) {
    for (const concurrency of [1, 8]) {
      for (const workload of ["page", "list", "patch"]) {
        for (let i = 0; i < apps.length; i++) {
          await measure(apps[(i + round) % apps.length], workload, concurrency, round);
        }
      }
    }
  }
} finally {
  for (const stop of cleanup.reverse()) {
    try { await stop(); } catch (error) { console.error(error); process.exitCode = 1; }
  }
}
