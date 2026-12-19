import { expect, it } from "bun:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { postgresLayer } from "@/db";
import timeline from "@/db/migrations/006_timeline";
import weeklyTargets from "@/db/migrations/007_weekly_time_goals";
import targetTypes from "@/db/migrations/008_time_goal_types";
import tasks from "@/db/migrations/009_tasks";
import goals from "@/db/migrations/010_goals";
import archivedLabels from "@/db/migrations/011_archive_time_goals";
import projects from "@/db/migrations/012_projects";
import taskAndProjectUpdates from "@/db/migrations/033_task_and_project_updates";

it.skipIf(!process.env.TEST_DATABASE_URL)(
  "preserves legacy goals, timers, and tasks when consolidating projects and migrating statuses",
  () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const schema = `projects_test_${crypto.randomUUID().replaceAll("-", "")}`;
        yield* sql.withTransaction(
          Effect.gen(function* () {
            yield* sql`CREATE SCHEMA ${sql(schema)}`;
            yield* sql`SET LOCAL search_path TO ${sql(schema)}`;
            yield* timeline;
            yield* weeklyTargets;
            yield* targetTypes;
            yield* tasks;
            yield* goals;
            yield* archivedLabels;
            yield* sql`
              INSERT INTO goals (id, title, notes, status, created_at)
              VALUES ('shared', 'Read a book', 'Keep reading', 'active', '2026-08-01T08:00:00Z'),
                     ('personal-only', 'Write a book', '', 'planned', '2026-08-02T08:00:00Z')
            `;
            yield* sql`
              INSERT INTO time_labels (id, name, color, goal_minutes, weekly_goal_minutes, goal_type, archived, created_at)
              VALUES ('shared', 'Focus', '#327b68', 60, 300, 'maximum', true, '2026-08-03T08:00:00Z'),
                     ('active', 'Exercise', '#327b68', 30, 0, 'minimum', false, '2026-08-04T08:00:00Z')
            `;
            yield* sql`
              INSERT INTO time_blocks (id, label_id, start_time, end_time, notes)
              VALUES ('history', 'shared', '2026-08-17T09:00:00Z', '2026-08-17T10:00:00Z', 'Writing'),
                     ('running', 'active', '2026-08-17T10:00:00Z', NULL, '')
            `;
            yield* sql`INSERT INTO tasks (id, title, completed) VALUES ('task', 'Existing task', true)`;

            yield* projects;

            expect(yield* sql`
              SELECT title, id = 'shared' AS kept_tracking_id, notes, status, goal_minutes, weekly_goal_minutes, goal_type,
                     color, archived, extract(day from created_at AT TIME ZONE 'UTC')::int AS created_day
              FROM projects WHERE title IN ('Read a book', 'Focus') ORDER BY title
            `).toEqual([
              {
                title: "Focus", kept_tracking_id: true,
                notes: "", status: "planned", goal_minutes: 60,
                weekly_goal_minutes: 300, goal_type: "maximum", color: "#327b68",
                archived: true, created_day: 3,
              },
              {
                title: "Read a book", kept_tracking_id: false,
                notes: "Keep reading", status: "active", goal_minutes: 0,
                weekly_goal_minutes: 0, goal_type: "minimum", color: "#327b68",
                archived: false, created_day: 1,
              },
            ]);
            expect(yield* sql`
              SELECT block.id, block.label_id, project.title, block.end_time IS NULL AS running, block.notes
              FROM time_blocks AS block JOIN projects AS project ON project.id = block.label_id
              ORDER BY block.id
            `).toEqual([
              { id: "history", label_id: "shared", title: "Focus", running: false, notes: "Writing" },
              { id: "running", label_id: "active", title: "Exercise", running: true, notes: "" },
            ]);
            const invalidReference = yield* sql.withTransaction(
              sql`UPDATE time_blocks SET label_id = 'missing' WHERE id = 'history'`,
            ).pipe(Effect.flip);
            expect(invalidReference.reason._tag).toBe("ConstraintError");
            expect(yield* sql`
              SELECT to_regclass('goals') IS NULL AND to_regclass('time_labels') IS NULL AS consolidated
            `).toEqual([{ consolidated: true }]);

            yield* sql`UPDATE time_blocks SET label_id = 'personal-only' WHERE id = 'history'`;
            expect(yield* sql`
              SELECT title, completed, project_id FROM tasks WHERE id = 'task'
            `).toEqual([{ title: "Existing task", completed: true, project_id: null }]);
            yield* sql`UPDATE tasks SET project_id = 'shared' WHERE id = 'task'`;
            expect(yield* sql`
              SELECT project_id FROM tasks WHERE id = 'task'
            `).toEqual([{ project_id: "shared" }]);
            yield* sql`DELETE FROM projects WHERE id = 'shared'`;
             expect(yield* sql`
               SELECT project_id FROM tasks WHERE id = 'task'
             `).toEqual([{ project_id: null }]);
            yield* sql`UPDATE projects SET status = 'achieved' WHERE id = 'personal-only'`;
            // A local draft allowed a time block to have both references.
            yield* sql`ALTER TABLE time_blocks ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL`;
            yield* sql`UPDATE time_blocks SET task_id = 'task' WHERE id = 'history'`;
            yield* taskAndProjectUpdates;
            // An installation that already ran the last draft can still upgrade.
            yield* taskAndProjectUpdates;
            yield* sql`INSERT INTO projects (id, title) VALUES ('new', 'New project')`;
            expect(yield* sql`SELECT title, status, icon FROM projects ORDER BY title`).toEqual([
              { title: "Exercise", status: "todo", icon: "folder-open" },
              { title: "New project", status: "todo", icon: "folder-open" },
              { title: "Read a book", status: "in-progress", icon: "folder-open" },
              { title: "Write a book", status: "done", icon: "folder-open" },
            ]);
            expect(yield* sql`SELECT status, type FROM tasks WHERE id = 'task'`)
              .toEqual([{ status: "done", type: null }]);
            expect(yield* sql`SELECT id, label_id, task_id FROM time_blocks ORDER BY id`).toEqual([
              { id: "history", label_id: null, task_id: "task" },
              { id: "running", label_id: "active", task_id: null },
            ]);
            const doubleReference = yield* sql.withTransaction(
              sql`UPDATE time_blocks SET task_id = 'task' WHERE id = 'running'`,
            ).pipe(Effect.flip);
            expect(doubleReference.reason._tag).toBe("ConstraintError");
            yield* sql`DELETE FROM tasks WHERE id = 'task'`;
            expect(yield* sql`SELECT label_id, task_id, notes FROM time_blocks WHERE id = 'history'`)
              .toEqual([{ label_id: null, task_id: null, notes: "Writing" }]);
            yield* sql`DROP SCHEMA ${sql(schema)} CASCADE`;
          }),
        );
      }).pipe(Effect.provide(postgresLayer("TEST_DATABASE_URL"))),
    ),
);
