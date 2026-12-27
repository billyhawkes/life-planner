// External HTTP test client. Exercise the public NodePort, including the
// service binding to the entity Worker and a subsequent R2 read.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://127.0.0.1:30691";
const request = async (path, method = "GET", payload, status = 200) => {
  const response = await fetch(origin + path, {
    method, body: JSON.stringify(payload), redirect: "error",
    headers: { "content-type": "application/json", connection: "close" },
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${response.status} ${body.slice(0, 150)}`);
  return body;
};
for (let i = 0; i < 30; i++) {
  try {
    await request("/api/notes");
    break;
  } catch (error) {
    if (i === 29) throw error;
    await delay(1000);
  }
}
assert.equal(await request("/notes"), readFileSync("tmp/workerd-tools/page.html", "utf8"));
assert.equal(await request("/planner-ui.js"), readFileSync("dist/client/planner-ui.js", "utf8"));
const payload = { name: `Preview ${crypto.randomUUID()}`, description: "One **note**." };
const note = JSON.parse(await request("/api/notes", "POST", payload));
assert.match(note.id, /^[a-f0-9]{32}$/);
const path = `/api/notes/${note.id}`;
try {
  assert.deepEqual(note, { ...payload, id: note.id });
  await request(`${path}/export`, "GET", undefined, 404);
  await request(`${path}/export`, "POST", undefined, 204);
  await request(path, "PATCH", { description: "Updated." });
  assert.equal(await request(`${path}/export`), `# ${payload.name}\n\nOne **note**.\n`);
  await request(`${path}/export`, "POST", undefined, 204);
  assert.equal(await request(`${path}/export`), `# ${payload.name}\n\nUpdated.\n`);
} finally {
  await request(path, "DELETE", undefined, 204);
}
await request(`${path}/export`, "GET", undefined, 404);
console.log("Passed: planner HTML, client JS, D1 Notes, Effect Cluster Markdown export and R2 snapshots.");
