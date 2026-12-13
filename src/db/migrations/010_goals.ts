import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'achieved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
});
