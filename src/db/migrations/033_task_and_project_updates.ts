import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // Also accept databases that ran the local drafts of this migration.
  yield* sql`
    ALTER TABLE tasks
      ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'todo',
      ADD COLUMN IF NOT EXISTS type TEXT,
      DROP CONSTRAINT IF EXISTS tasks_status_check,
      DROP CONSTRAINT IF EXISTS tasks_type_check
  `;
  yield* sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'tasks'::regclass AND attname = 'completed' AND NOT attisdropped
      ) THEN
        UPDATE tasks SET status = 'done' WHERE completed;
        ALTER TABLE tasks DROP COLUMN completed;
      END IF;
    END
    $$
  `;
  yield* sql`ALTER TABLE tasks ALTER COLUMN type DROP DEFAULT, ALTER COLUMN type DROP NOT NULL`;
  yield* sql`
    UPDATE tasks SET type = CASE type
      WHEN 'general' THEN NULL
      WHEN 'new-work' THEN 'feature'
      WHEN 'fix' THEN 'bug'
      WHEN 'maintenance' THEN 'chore'
    END WHERE type IN ('general', 'new-work', 'fix', 'maintenance')
  `;
  yield* sql`
    ALTER TABLE tasks
      ADD CONSTRAINT tasks_status_check CHECK (status IN ('todo', 'in-progress', 'done')),
      ADD CONSTRAINT tasks_type_check CHECK (type IN ('feature', 'bug', 'chore'))
  `;

  // Some installations have a single check for these project fields.
  yield* sql`
    ALTER TABLE projects
      DROP CONSTRAINT IF EXISTS projects_fields,
      DROP CONSTRAINT IF EXISTS projects_title_check,
      DROP CONSTRAINT IF EXISTS projects_notes_check,
      DROP CONSTRAINT IF EXISTS projects_status_check,
      DROP CONSTRAINT IF EXISTS projects_goal_minutes_check,
      DROP CONSTRAINT IF EXISTS projects_weekly_goal_minutes_check,
      DROP CONSTRAINT IF EXISTS projects_goal_type_check,
      ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'folder-open'
        CHECK (length(icon) <= 100 AND icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
  `;
  yield* sql`
    UPDATE projects SET status = CASE status
      WHEN 'planned' THEN 'todo'
      WHEN 'active' THEN 'in-progress'
      WHEN 'achieved' THEN 'done'
    END WHERE status IN ('planned', 'active', 'achieved')
  `;
  yield* sql`
    ALTER TABLE projects
      ALTER COLUMN status SET DEFAULT 'todo',
      ADD CONSTRAINT projects_fields CHECK (
        length(trim(title)) BETWEEN 1 AND 200
        AND length(notes) <= 2000
        AND status IN ('todo', 'in-progress', 'done')
        AND goal_minutes BETWEEN 0 AND 1440
        AND weekly_goal_minutes BETWEEN 0 AND 10080
        AND goal_type IN ('minimum', 'maximum')
      )
  `;

  yield* sql`
    ALTER TABLE time_blocks
      ALTER COLUMN label_id DROP NOT NULL,
      ADD COLUMN IF NOT EXISTS task_id TEXT,
      DROP CONSTRAINT IF EXISTS time_block_reference,
      DROP CONSTRAINT IF EXISTS time_blocks_single_reference,
      DROP CONSTRAINT IF EXISTS time_blocks_task_id_fkey
  `;
  // The task assignment takes precedence on blocks written by the local drafts.
  yield* sql`UPDATE time_blocks SET label_id = NULL WHERE task_id IS NOT NULL AND label_id IS NOT NULL`;
  yield* sql`
    ALTER TABLE time_blocks
      ADD CONSTRAINT time_blocks_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
      ADD CONSTRAINT time_blocks_single_reference CHECK (num_nonnulls(label_id, task_id) <= 1)
  `;
  yield* sql`DROP INDEX IF EXISTS time_blocks_task_range`;
  yield* sql`CREATE INDEX IF NOT EXISTS time_blocks_task_id ON time_blocks (task_id) WHERE task_id IS NOT NULL`;
});
