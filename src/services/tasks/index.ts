import { Clock, Context, Effect, Layer, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient, SqlSchema } from "effect/sql";
import { DatabaseLive, DatabaseTest } from "@/db";
import { localDay } from "@/lib/planner-date";
import {
  ListTasksRequest,
  Task,
  TaskDataError,
  TaskIdParams,
  TaskPayload,
  UpdateTaskRequest,
} from "./schema";

const databaseError = (cause: unknown) =>
  new TaskDataError({ message: "Could not load or save tasks", cause });

export class Tasks extends Context.Service<Tasks>()("Tasks", {
  make: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const random = yield* SecureRandom.SecureRandom.pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
    const listQuery = SqlSchema.findAll({
      Request: ListTasksRequest,
      Result: Task,
      execute: ({ projectId }) => sql`
        SELECT id, title, date::text, notes, completed, project_id AS "projectId" FROM tasks
        ${projectId === undefined ? sql`` : sql`WHERE project_id = ${projectId}`}
        ORDER BY completed, date NULLS FIRST, created_at, id`,
    });
    const getQuery = SqlSchema.findOneOption({
      Request: TaskIdParams,
      Result: Task,
      execute: ({ id }) => sql`
        SELECT id, title, date::text, notes, completed, project_id AS "projectId" FROM tasks WHERE id = ${id}`,
    });
    const createQuery = SqlSchema.findOne({
      Request: Schema.Struct({ payload: TaskPayload }).annotate({
        identifier: "CreateTaskRequest",
      }),
      Result: Task,
      execute: ({ payload }) => Effect.gen(function* () {
        const id = yield* random.uuidV7();
        const completed = payload.completed ?? false;
        const date = payload.date ?? (completed ? localDay(yield* Clock.currentTimeMillis) : null);
        return yield* sql`
        INSERT INTO tasks (id, title, date, notes, project_id, completed)
        VALUES (${id}, ${payload.title}, ${date}::date, ${payload.notes}, ${payload.projectId ?? null}, ${completed})
        RETURNING id, title, date::text, notes, completed, project_id AS "projectId"`;
      }),
    });
    const updateQuery = SqlSchema.findOneOption({
      Request: UpdateTaskRequest,
      Result: Task,
      execute: ({ id, payload }) => Effect.gen(function* () {
        const today = localDay(yield* Clock.currentTimeMillis);
        return yield* sql`
        UPDATE tasks SET title = COALESCE(${payload.title ?? null}, title),
          notes = COALESCE(${payload.notes ?? null}, notes),
          completed = COALESCE(${payload.completed ?? null}, completed),
          project_id = CASE WHEN ${payload.projectId !== undefined}
            THEN ${payload.projectId ?? null}::text ELSE project_id END,
          date = CASE WHEN COALESCE(${payload.completed ?? null}, completed)
            THEN COALESCE(${payload.date ?? null}::date, date, ${today}::date)
            WHEN ${payload.date !== undefined} THEN ${payload.date ?? null}::date
            ELSE date END
        WHERE id = ${id}
        RETURNING id, title, date::text, notes, completed, project_id AS "projectId"`;
      }),
    });
    const removeQuery = SqlSchema.findAll({
      Request: TaskIdParams,
      Result: TaskIdParams,
      execute: ({ id }) => sql`DELETE FROM tasks WHERE id = ${id} RETURNING id`,
    });
    const list = Effect.fn("Tasks.list")((input: typeof ListTasksRequest.Type) =>
      listQuery(input).pipe(Effect.mapError(databaseError)),
    );
    const get = Effect.fn("Tasks.get")((input: { readonly id: string }) =>
      getQuery(input).pipe(
        Effect.map(Option.getOrUndefined),
        Effect.mapError(databaseError),
      ),
    );
    const create = Effect.fn("Tasks.create")(
      (input: { readonly payload: TaskPayload }) =>
        createQuery(input).pipe(Effect.mapError(databaseError)),
    );
    const update = Effect.fn("Tasks.update")(
      (input: typeof UpdateTaskRequest.Type) =>
        updateQuery(input).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.mapError(databaseError),
        ),
    );
    const remove = Effect.fn("Tasks.remove")((input: { readonly id: string }) =>
      removeQuery(input).pipe(
        Effect.map((rows) => rows.length > 0),
        Effect.mapError(databaseError),
      ),
    );
    return { list, get, create, update, remove };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
  static readonly layer = this.baseLayer.pipe(Layer.provide(DatabaseLive));
  static readonly testLayer = this.baseLayer.pipe(Layer.provide(DatabaseTest));
}
