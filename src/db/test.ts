import { SqliteClient } from "@effect/sql-sqlite-bun";
import { BunServices } from "@effect/platform-bun";
import { Effect, FileSystem, Layer, Path } from "effect";
import { SqlClient } from "effect/sql";

const statements = await Effect.runPromise(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* path.fromFileUrl(
      new URL("./migrations/", import.meta.url),
    );
    const files = (yield* fs.readDirectory(root))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const scripts = yield* Effect.forEach(files, (name) =>
      fs.readFileString(path.join(root, name)),
    );
    return scripts
      .flatMap((script) => script.split(";"))
      .filter((statement) => statement.trim());
  }).pipe(Effect.provide(BunServices.layer)),
);

const migrations = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`PRAGMA foreign_keys = ON`;
    for (const statement of statements) yield* sql.unsafe(statement);
  }),
);

export const databaseTest = (
  options: Pick<
    SqliteClient.SqliteClientConfig,
    "transformQueryNames" | "transformResultNames"
  > = {},
) =>
  migrations.pipe(
    Layer.provideMerge(
      SqliteClient.layer({ filename: ":memory:", ...options }),
    ),
  );
export const DatabaseTest = databaseTest();
