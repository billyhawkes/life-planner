import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE time_labels ADD COLUMN goal_type TEXT NOT NULL DEFAULT 'minimum' CHECK (goal_type IN ('minimum', 'maximum'))`;
  yield* sql`UPDATE time_labels SET goal_type = 'maximum' WHERE lower(trim(name)) = 'work'`;
});
