// Rehearse the Postgres export against the actual D1 and registry migrations.
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { FileStorage } from "@krak-stack/registry/file-storage";
import { DateTime, Effect, FileSystem, Layer, Path, Schema, Stdio } from "effect";
import { Digest } from "effect/crypto";
import { SqlClient } from "effect/sql";
import { WorkflowEngine } from "effect/workflow";
import { databaseTest } from "@/db/test";
import { assetServices, assetSqlNames, owner } from "@/services/assets";

const tables = [
  "notes", "projects", "tasks", "time_blocks", "habits", "habit_completions",
  "workouts", "assets", "asset_processings", "asset_chunks", "budget_accounts", "budget_transactions",
] as const;
const Row = Schema.Record(Schema.String, Schema.Json);
const rows = Schema.NullOr(Schema.Array(Row));
const Export = Schema.fromJsonString(Schema.StructWithRest(
  Schema.Struct({ activeUploads: Schema.Literal(0) }),
  [Schema.Record(Schema.Literals(tables), rows)],
));
const fileInfo = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  checksum: Schema.String,
  byte_size: Schema.Int,
});
const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

const convert = (key: string, value: Schema.Json) => {
  if (typeof value === "boolean") return Number(value);
  if (value !== null && typeof value === "object") return encodeJson(value);
  if (typeof value === "string" && /T\d\d:\d\d:\d\d/.test(value) &&
      (key.endsWith("_at") || key.endsWith("_time") || key.endsWith("_date"))) {
    return DateTime.formatIso(DateTime.makeUnsafe(value));
  }
  return value;
};

const db = databaseTest(assetSqlNames);
const assets = assetServices.pipe(
  Layer.provide(WorkflowEngine.layerMemory),
  Layer.provide(Layer.mock(FileStorage, {})),
  Layer.provide(db),
);

const verify = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const [dir] = yield* Stdio.Stdio.use((stdio) => stdio.args);
  if (!dir || !(yield* fs.exists(path.join(dir, "verified")))) return yield* Effect.fail("Expected a verified export");
  const source = yield* Schema.decodeEffect(Export)(yield* fs.readFileString(path.join(dir, "source.json")));
  const digest = yield* Digest.Digest;
  const sql = yield* SqlClient.SqlClient;
  for (const table of tables) {
    const records = source[table] ?? [];
    const columns = yield* sql<{ name: string }>`PRAGMA table_info(${sql(table)})`;
    for (const row of records) {
      const values = Object.fromEntries(Object.entries(row).map(([key, value]) => [key, convert(key, value)]));
      if (columns.some(({ name }) => !(name in values)) || columns.length !== Object.keys(values).length)
        return yield* Effect.fail(`Column mismatch: ${table}`);
      if (table === "assets") {
        const file = yield* Schema.decodeUnknownEffect(fileInfo)(row);
        const bytes = yield* fs.readFile(path.join(dir, "files", file.id));
        const hash = yield* digest.digestHex(Digest.sha256, bytes);
        if (file.byte_size !== bytes.length || file.checksum !== hash)
          return yield* Effect.fail("Asset integrity check failed");
        values.organization_id = owner.organizationId;
        values.created_by = owner.actorId;
      }
      yield* sql`INSERT INTO ${sql(table)} ${sql.insert(values)}`;
    }
    const [count] = yield* sql<{ total: number }>`SELECT count(*) AS total FROM ${sql(table)}`;
    if (count?.total !== records.length) return yield* Effect.fail(`Row count mismatch: ${table}`);
    yield* Effect.log(`${table}: ${records.length}`);
  }
  const broken = yield* sql`PRAGMA foreign_key_check`;
  const missing = yield* sql`SELECT 1 FROM budget_accounts WHERE logo_asset_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM assets WHERE id = logo_asset_id)`;
  if (broken.length || missing.length) return yield* Effect.fail("Broken references");
});

BunRuntime.runMain(verify.pipe(
  Effect.provide(Layer.mergeAll(db, assets, BunServices.layer, Digest.layerWebCrypto)),
  Effect.catchCause(() => Effect.fail("Export verification failed; source data withheld")),
));
