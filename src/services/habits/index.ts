import { SecureRandom } from "effect/crypto";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import {
  Habit,
  HabitCompletion,
  HabitDataError,
  HabitOccurrence,
  HabitPayload,
  HabitScheduleQuery,
  HabitIdParams,
} from "./schema";

const databaseError = (message: string) => (cause: unknown) =>
  new HabitDataError({ message, cause });

export class Habits extends Context.Service<Habits>()("Habits", {
  make: Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom.pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
    const sql = yield* SqlClient.SqlClient;
    const createQuery = SqlSchema.findOne({
      Request: Schema.Struct({ payload: HabitPayload }).annotate({
        identifier: "CreateHabitRequest",
      }),
      Result: Habit,
      execute: ({ payload }) =>
        random.uuidV7().pipe(
          Effect.flatMap(
            (id) => sql`
        INSERT INTO habits (id, name, icon, start_date, notes)
        VALUES (${id}, ${payload.name}, ${payload.icon}, ${payload.startDate}, ${payload.notes})
        RETURNING id, name, icon, start_date AS "startDate", notes`,
          ),
        ),
    });
    const create = Effect.fn("Habits.create")(
      (input: { readonly payload: HabitPayload }) =>
        createQuery(input).pipe(
          Effect.mapError(databaseError("Could not create habit")),
        ),
    );

    const listQuery = SqlSchema.findAll({
      Request: Schema.Struct({}).annotate({ identifier: "ListHabitsRequest" }),
      Result: Habit,
      execute: () =>
        sql`SELECT id, name, icon, start_date AS "startDate", notes FROM habits ORDER BY created_at, id`,
    });
    const list = Effect.fn("Habits.list")((input: {}) =>
      listQuery(input).pipe(
        Effect.mapError(databaseError("Could not load habits")),
      ),
    );

    const getQuery = SqlSchema.findOneOption({
      Request: HabitIdParams,
      Result: Habit,
      execute: ({ id }) => sql`
        SELECT id, name, icon, start_date AS "startDate", notes
        FROM habits
        WHERE id = ${id}
      `,
    });
    const get = Effect.fn("Habits.get")((input: { readonly id: string }) =>
      getQuery(input).pipe(
        Effect.map(Option.getOrUndefined),
        Effect.mapError(databaseError("Could not load habit")),
      ),
    );

    const updateQuery = SqlSchema.findOneOption({
      Request: Schema.Struct({
        id: Schema.String,
        payload: HabitPayload,
      }).annotate({ identifier: "UpdateHabitRequest" }),
      Result: Habit,
      execute: ({ id, payload }) => sql`
        UPDATE habits
        SET name = ${payload.name}, icon = ${payload.icon}, start_date = ${payload.startDate}, notes = ${payload.notes}
        WHERE id = ${id}
        RETURNING id, name, icon, start_date AS "startDate", notes
      `,
    });
    const update = Effect.fn("Habits.update")(
      (input: { readonly id: string; readonly payload: HabitPayload }) =>
        updateQuery(input).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.mapError(databaseError("Could not update habit")),
        ),
    );

    const scheduleQuery = SqlSchema.findAll({
      Request: Schema.Struct(HabitScheduleQuery.fields).annotate({
        identifier: "HabitScheduleRequest",
      }),
      Result: Schema.Struct({ ...HabitOccurrence.fields, habit: Schema.fromJsonString(Habit), completed: Schema.BooleanFromBit }),
      execute: ({ after, before }) => sql`
        WITH RECURSIVE days(day) AS (
          SELECT ${after} WHERE ${after} < ${before}
          UNION ALL SELECT date(day, '+1 day') FROM days WHERE date(day, '+1 day') < ${before}
        )
        SELECT json_object('id', h.id, 'name', h.name, 'icon', h.icon, 'startDate', h.start_date, 'notes', h.notes) AS habit,
          d.day AS date, coalesce(c.completed, false) AS completed
        FROM days d
        JOIN habits h ON h.start_date <= d.day
        LEFT JOIN habit_completions c ON c.habit_id = h.id AND c.date = d.day
        ORDER BY d.day, h.created_at, h.id`,
    });
    const schedule = Effect.fn("Habits.schedule")(
      (input: { readonly after: string; readonly before: string }) =>
        scheduleQuery(input).pipe(
          Effect.mapError(databaseError("Could not load habit schedule")),
        ),
    );

    const completionQuery = SqlSchema.findAll({
      Request: Schema.Struct({
        id: Schema.String,
        payload: HabitCompletion,
      }).annotate({ identifier: "SetHabitCompletionRequest" }),
      Result: Schema.Struct({ ...HabitCompletion.fields, completed: Schema.BooleanFromBit }),
      execute: ({ id, payload }) => sql`
        INSERT INTO habit_completions (habit_id, date, completed)
        SELECT id, ${payload.date}, ${Number(payload.completed)} FROM habits
        WHERE id = ${id} AND start_date <= ${payload.date}
        ON CONFLICT (habit_id, date) DO UPDATE SET completed = EXCLUDED.completed
        RETURNING date, completed`,
    });
    const setCompletion = Effect.fn("Habits.setCompletion")(
      (input: {
        readonly id: string;
        readonly payload: typeof HabitCompletion.Type;
      }) =>
        completionQuery(input).pipe(
          Effect.map((rows) => rows[0]),
          Effect.mapError(databaseError("Could not update habit completion")),
        ),
    );
    const removeQuery = SqlSchema.findAll({
      Request: HabitIdParams,
      Result: HabitIdParams,
      execute: ({ id }) =>
        sql`DELETE FROM habits WHERE id = ${id} RETURNING id`,
    });
    const remove = Effect.fn("Habits.remove")(
      (input: { readonly id: string }) =>
        removeQuery(input).pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.mapError(databaseError("Could not delete habit")),
        ),
    );
    return { create, list, get, update, schedule, setCompletion, remove };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
}
