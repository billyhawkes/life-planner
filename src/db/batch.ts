import { D1Client } from "@effect/sql-d1";
import { Effect, Option } from "effect";
import { SqlClient, type Statement } from "effect/sql";

// D1 transactions are batches. Reject a stale read inside the same transaction
// as the writes, so two pods cannot independently confirm the same snapshot.
export const beginBatch = Effect.fn("Database.beginBatch")(function* (scope: string) {
  const sql = yield* SqlClient.SqlClient;
  const d1 = yield* Effect.serviceOption(D1Client.D1Client);
  const [row] = yield* sql<{ version: number }>`SELECT version FROM revisions WHERE scope = ${scope}`;
  const version = row?.version ?? 0;
  return (writes: ReadonlyArray<Statement.Statement<unknown>>) => {
    const statements = [
      sql`INSERT INTO revisions(scope, version) VALUES (${scope}, 1)
          ON CONFLICT(scope) DO UPDATE SET version = CASE WHEN version = ${version} THEN version + 1 ELSE -1 END`,
      ...writes,
    ];
    return Option.isSome(d1)
      ? d1.value.batch(statements).pipe(Effect.asVoid)
      : sql.withTransaction(Effect.forEach(statements, (s) => s, { discard: true }));
  };
});
