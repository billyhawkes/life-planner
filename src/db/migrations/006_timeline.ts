import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE time_labels (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    goal_minutes INTEGER NOT NULL CHECK (goal_minutes BETWEEN 0 AND 1440),
    color TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  yield* sql`CREATE TABLE time_blocks (
    id TEXT PRIMARY KEY,
    label_id TEXT NOT NULL REFERENCES time_labels(id),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    notes TEXT NOT NULL DEFAULT '',
    CHECK (end_time IS NULL OR end_time > start_time)
  )`;
  yield* sql`CREATE UNIQUE INDEX time_blocks_one_running ON time_blocks ((true)) WHERE end_time IS NULL`;
  yield* sql`CREATE INDEX time_blocks_start ON time_blocks (start_time)`;
});
