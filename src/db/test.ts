import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("./migrations/", import.meta.url);
const statements = readdirSync(root).filter((name) => name.endsWith(".sql")).sort()
  .flatMap((name) => readFileSync(new URL(name, root), "utf8").split(";"))
  .filter((statement) => statement.trim());

const migrations = Layer.effectDiscard(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`PRAGMA foreign_keys = ON`;
  for (const statement of statements) yield* sql.unsafe(statement);
}));

export const databaseTest = (options: Pick<SqliteClient.SqliteClientConfig, "transformQueryNames" | "transformResultNames"> = {}) =>
  migrations.pipe(Layer.provideMerge(SqliteClient.layer({ filename: ":memory:", ...options })));
export const DatabaseTest = databaseTest();
