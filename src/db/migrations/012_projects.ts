import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Keep writes from older app instances from slipping in during the copy.
  yield* sql`LOCK TABLE goals, time_labels, time_blocks IN ACCESS EXCLUSIVE MODE`;
  yield* sql`CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'achieved')),
    goal_minutes INTEGER NOT NULL DEFAULT 0 CHECK (goal_minutes BETWEEN 0 AND 1440),
    weekly_goal_minutes INTEGER NOT NULL DEFAULT 0 CHECK (weekly_goal_minutes BETWEEN 0 AND 10080),
    goal_type TEXT NOT NULL DEFAULT 'minimum' CHECK (goal_type IN ('minimum', 'maximum')),
    color TEXT NOT NULL DEFAULT '#327b68',
    archived BOOLEAN NOT NULL DEFAULT false
  )`;
  yield* sql`
    INSERT INTO projects (id, title, created_at, goal_minutes, weekly_goal_minutes, goal_type, color, archived)
    SELECT id, name, created_at, goal_minutes, weekly_goal_minutes, goal_type, color, archived
    FROM time_labels
  `;
  // Keep the ID referenced by time blocks if both legacy tables used it.
  yield* sql`
    INSERT INTO projects (id, title, created_at, notes, status)
    SELECT CASE WHEN time_labels.id IS NULL THEN goals.id ELSE gen_random_uuid()::text END,
      goals.title, goals.created_at, goals.notes, goals.status
    FROM goals LEFT JOIN time_labels ON time_labels.id = goals.id
  `;
  yield* sql`
    ALTER TABLE time_blocks
      DROP CONSTRAINT time_blocks_label_id_fkey,
      ADD CONSTRAINT time_blocks_project_fkey FOREIGN KEY (label_id) REFERENCES projects (id)
  `;
  yield* sql`
    ALTER TABLE tasks ADD COLUMN project_id TEXT REFERENCES projects (id) ON DELETE SET NULL
  `;
  yield* sql`CREATE INDEX tasks_project_id ON tasks (project_id)`;
  yield* sql`DROP TABLE goals, time_labels`;
});
