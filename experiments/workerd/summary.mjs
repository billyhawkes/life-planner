import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const rows = readFileSync(process.argv[2] ?? "tmp/workerd-tools/run.log", "utf8")
  .split("\n").filter(line => /^\d+,/.test(line)).map(line => line.split(","));
assert.ok([36, 54, 72].includes(rows.length), "Expected three complete rounds");
const median = (rows, column) => rows.map(row => Number(row[column])).sort((a, b) => a - b)[1];
console.log("host,workload,concurrency,p50_ms,p95_ms,rps");
for (const group of Object.values(Object.groupBy(rows, row => row.slice(1, 4).join(",")))) {
  assert.equal(new Set(group.map(row => row[0])).size, 3);
  console.log([...group[0].slice(1, 4), ...[4, 5, 6].map(column => median(group, column))].join(","));
}
