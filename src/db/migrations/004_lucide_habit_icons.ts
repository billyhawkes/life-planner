import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`UPDATE habits SET icon = CASE icon
    WHEN '📖' THEN 'book-open'
    WHEN '💧' THEN 'droplet'
    WHEN '🧘' THEN 'person-standing'
    WHEN '🚶' THEN 'footprints'
    WHEN '🏃' THEN 'activity'
    WHEN '💪' THEN 'dumbbell'
    WHEN '🥗' THEN 'salad'
    WHEN '💊' THEN 'pill'
    WHEN '🧹' THEN 'sparkles'
    WHEN '✍️' THEN 'pencil'
    WHEN '🌱' THEN 'sprout'
    ELSE 'circle-check'
  END`;
  yield* sql`ALTER TABLE habits ALTER COLUMN icon SET DEFAULT 'circle-check'`;
});
