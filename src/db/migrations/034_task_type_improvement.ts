import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    ALTER TABLE tasks
      DROP CONSTRAINT tasks_type_check,
      ADD CONSTRAINT tasks_type_check CHECK (type IN ('feature', 'bug', 'chore', 'improvement'))
  `;
});
