import { SecureRandom } from "effect/crypto";
import { Clock, Context, DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { DatabaseLive, DatabaseTest } from "@/db";
import { instantIso, instantMillis, localTimestampMillis } from "@/lib/planner-date";
import {
  Workout,
  WorkoutDataError,
  WorkoutIdParams,
  WorkoutActivityRow,
  WorkoutListQuery,
  WorkoutPayload,
  WorkoutSummaryQuery,
  UpdateWorkoutRequest,
  type WorkoutSearchInput,
} from "./schema";
import { findWorkoutActivity } from "./activities";

const databaseError = (message: string) => (cause: unknown) =>
  new WorkoutDataError({ message, cause });
const decodeWorkouts = Schema.decodeUnknownEffect(Schema.Array(Workout));

const mondayStart = (date: DateTime.DateTime) =>
  DateTime.startOf(date, "week", { weekStartsOn: 1 });

const weekRange = (date: DateTime.Utc) => {
  const start = mondayStart(DateTime.setZone(date, DateTime.zoneMakeLocal()));
  return { start, end: DateTime.add(start, { days: 7 }) };
};

const planActivityKey = (activity: string) =>
  findWorkoutActivity(activity)?.value ?? activity.trim().toLowerCase();

const findMatchingPlan = (
  workout: Workout,
  plans: ReadonlyArray<Workout>,
  used: ReadonlySet<string>,
) => {
  const activity = planActivityKey(workout.activityType);
  const start = instantMillis(workout.startDate);
  const matchWindow = 12 * 60 * 60 * 1000;
  let closest: Workout | undefined;
  let closestDifference = matchWindow + 1;
  for (const plan of plans) {
    if (
      used.has(plan.id) ||
      planActivityKey(plan.activityType) !== activity
    )
      continue;
    const difference = Math.abs(instantMillis(plan.startDate) - start);
    if (difference <= matchWindow && difference < closestDifference) {
      closest = plan;
      closestDifference = difference;
    }
  }
  return closest;
};

export class Workouts extends Context.Service<Workouts>()("Workouts", {
  make: Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom.pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
    const sql = yield* SqlClient.SqlClient;
    // JSON construction omits nullable optional fields and keeps the public schema unchanged.
    const columns = sql`jsonb_strip_nulls(jsonb_build_object(
    'id', id, 'activityType', activity_type, 'status', status,
    'startDate', start_date, 'endDate', end_date, 'durationMinutes', duration_minutes,
    'sourceName', source_name, 'indoor', indoor, 'distanceKilometres', distance_kilometres,
    'activeEnergyKilocalories', active_energy_kilocalories, 'notes', notes,
    'heartRate', CASE WHEN heart_rate_average IS NOT NULL AND heart_rate_minimum IS NOT NULL
      AND heart_rate_maximum IS NOT NULL THEN jsonb_build_object(
        'average', heart_rate_average, 'minimum', heart_rate_minimum, 'maximum', heart_rate_maximum)
      ELSE NULL END
  )) AS workout`;
    const decodeRows = (rows: ReadonlyArray<{ readonly workout: unknown }>) =>
      decodeWorkouts(rows.map((row) => row.workout));

    const workoutRow = Schema.Struct({ workout: Workout }).annotate({
      identifier: "WorkoutRow",
    });
    const findOne = SqlSchema.findOneOption({
      Request: WorkoutIdParams,
      Result: workoutRow,
      execute: ({ id }) =>
        sql`SELECT ${columns} FROM workouts WHERE id = ${id}`,
    });
    const get = Effect.fn("Workouts.get")(
      (input: typeof WorkoutIdParams.Type) =>
        findOne(input).pipe(
          Effect.map(Option.map((row) => row.workout)),
          Effect.map(Option.getOrUndefined),
          Effect.mapError(databaseError("Could not load workout")),
        ),
    );

    const sortColumns = new Map([
      ["startDate", sql`start_date`],
      ["status", sql`status`],
      ["activityType", sql`activity_type`],
      ["durationMinutes", sql`duration_minutes`],
      ["distanceKilometres", sql`coalesce(distance_kilometres, 0)`],
      ["heartRate", sql`coalesce(heart_rate_average, 0)`],
      ["notes", sql`coalesce(notes, '')`],
    ]);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const search = Effect.fn("Workouts.search")(
      function* (input: WorkoutSearchInput) {
        const filters = [sql`TRUE`];
        if (input.week) {
          const { start, end } = weekRange(yield* DateTime.now);
          filters.push(
            sql`start_date >= ${DateTime.formatIso(start)}::timestamptz AND start_date < ${DateTime.formatIso(end)}::timestamptz`,
          );
        }
        if (input.after)
          filters.push(sql`start_date >= ${input.after}::timestamptz`);
        if (input.before)
          filters.push(sql`start_date < ${input.before}::timestamptz`);
        if (input.search)
          filters.push(sql`strpos(lower(concat_ws(' ', activity_type, status, notes,
      to_char(start_date AT TIME ZONE ${timeZone}, 'Mon FMDD, YYYY'), start_date::text)), ${input.search.toLowerCase()}) > 0`);
        const where = sql.and(filters);
        const [count] = yield* sql<{
          total: number;
        }>`SELECT count(*)::integer AS total FROM workouts WHERE ${where}`;
        const total = count!.total;
        const pageSize =
          input.pageSize === null
            ? null
            : Math.max(1, Math.min(500, Math.floor(input.pageSize ?? 25)));
        const pages =
          pageSize === null ? 1 : Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(pages, Math.max(1, Math.floor(input.page ?? 1)));
        const sort = input.sort ?? "-startDate";
        const column =
          sortColumns.get(sort.replace(/^-/, "")) ?? sql`start_date`;
        const direction = sort.startsWith("-") ? sql`DESC` : sql`ASC`;
        const pagination =
          pageSize === null
            ? sql``
            : sql`LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
        const workouts = yield* sql<{
          workout: unknown;
        }>`SELECT ${columns} FROM workouts
      WHERE ${where} ORDER BY ${column} ${direction}, start_date DESC, id ASC ${pagination}`.pipe(
          Effect.flatMap(decodeRows),
        );
        return { workouts, total, page, pages };
      },
      Effect.mapError(databaseError("Could not search workouts")),
    );

    const schedule = Effect.fn("Workouts.schedule")(function* (input: {
      readonly month?: string;
      readonly week?: string;
      readonly search?: string;
      readonly sort?: string;
    }) {
      const selectedDay = input.month ? `${input.month}-01` : input.week;
      const timeZone = DateTime.zoneMakeLocal();
      const selected = selectedDay
        ? DateTime.makeZoned(selectedDay, { timeZone, adjustForTimeZone: true })
        : Option.some(DateTime.setZone(yield* DateTime.now, timeZone));
      if (Option.isNone(selected))
        return yield* new WorkoutDataError({
          message: "Invalid schedule month",
        });
      const start = mondayStart(selected.value);
      const length = input.month ? 42 : 7;
      const dayAt = (days: number) => DateTime.add(start, { days });
      const result = yield* search({
        search: input.search,
        sort: input.sort,
        after: DateTime.formatIso(start),
        before: DateTime.formatIso(dayAt(length)),
        pageSize: null,
      });
      const days = Array.from({ length }, (_, index) => {
        const date = dayAt(index);
        const next = dayAt(index + 1);
        return {
          date: DateTime.formatIsoDate(date),
          workouts: result.workouts.filter((workout) => {
            const time = instantMillis(workout.startDate);
            return time >= date.epochMilliseconds && time < next.epochMilliseconds;
          }),
        };
      });
      return { days, total: result.total };
    });

    const overview = Effect.fn("Workouts.overview")(
      function* ({
        activityType,
        after,
      }: {
        readonly activityType: string;
        readonly after?: string | undefined;
      }) {
        const now = yield* DateTime.now;
        const { start, end } = weekRange(now);
        const [totals] = yield* sql<{
          completedCount: number;
          distanceKilometres: number;
        }>`SELECT count(*)::integer AS "completedCount",
      coalesce(sum(distance_kilometres) FILTER (WHERE activity_type IN ('Running', 'Cycling')), 0)::double precision AS "distanceKilometres"
      FROM workouts WHERE status = 'completed' AND start_date >= ${DateTime.formatIso(start)}::timestamptz AND start_date < ${DateTime.formatIso(end)}::timestamptz`;
        const [latest] = yield* sql<{
          pace: number;
        }>`SELECT duration_minutes / distance_kilometres AS pace FROM workouts
      WHERE status = 'completed' AND activity_type = 'Running' AND distance_kilometres > 0 AND start_date <= ${DateTime.formatIso(now)}::timestamptz
      ORDER BY start_date DESC, id ASC LIMIT 1`;
        const knownActivity = findWorkoutActivity(activityType);
        const matchesActivity = knownActivity
          ? sql`regexp_replace(lower(activity_type), '[^a-z0-9]', '', 'g') =
                regexp_replace(lower(${knownActivity.label}::text), '[^a-z0-9]', '', 'g')`
          : sql`lower(activity_type) = lower(${activityType}::text)`;
        const trends = yield* sql<{
          workout: unknown;
        }>`SELECT ${columns} FROM workouts
       WHERE status = 'completed' AND ${matchesActivity}
      AND ${after ? sql`start_date >= ${after}::timestamptz` : sql`TRUE`}
      ORDER BY start_date ASC, id ASC`.pipe(Effect.flatMap(decodeRows));
        return {
          completedCount: totals!.completedCount,
          distanceKilometres: totals!.distanceKilometres,
          currentPace: latest?.pace,
          trends,
        };
      },
      Effect.mapError(databaseError("Could not load training overview")),
    );

    const listActivityTypes = SqlSchema.findAll({
      Request: Schema.Struct({}).annotate({ identifier: "ListWorkoutActivityTypes" }),
      Result: WorkoutActivityRow,
      execute: () => sql`
        SELECT DISTINCT activity_type AS "activityType"
        FROM workouts ORDER BY "activityType"
      `,
    });

    const list = Effect.fn("Workouts.list")((input: typeof WorkoutListQuery.Type) => {
      const filters = [sql`TRUE`];
      if (input.activityType)
        filters.push(sql`activity_type ILIKE ${input.activityType}`);
      if (input.after)
        filters.push(sql`start_date >= ${input.after}::timestamptz`);
      if (input.before)
        filters.push(sql`start_date <= ${input.before}::timestamptz`);
      return sql<{ workout: unknown }>`SELECT ${columns} FROM workouts
      WHERE ${sql.and(filters)} ORDER BY start_date DESC
      LIMIT ${Math.min(Math.max(input.limit ?? 20, 1), 500)}`.pipe(
        Effect.flatMap(decodeRows),
        Effect.mapError(databaseError("Could not load workouts")),
      );
    });

    const summary = Effect.fn("Workouts.summary")(
      function* (input: typeof WorkoutSummaryQuery.Type) {
        const days = Math.min(Math.max(input.days ?? 28, 1), 3650);
        const now = yield* Clock.currentTimeMillis;
        const rows = yield* sql<{
          workout: unknown;
        }>`SELECT ${columns} FROM workouts
      WHERE status = 'completed' AND start_date >= ${instantIso(now - days * 86400000)}::timestamptz`.pipe(
          Effect.flatMap(decodeRows),
        );
        const byActivityType: Record<string, number> = {};
        for (const row of rows)
          byActivityType[row.activityType] =
            (byActivityType[row.activityType] ?? 0) + 1;
        return {
          days,
          workoutCount: rows.length,
          totalDurationMinutes: rows.reduce(
            (sum, row) => sum + row.durationMinutes,
            0,
          ),
          totalDistanceKilometres: rows.reduce(
            (sum, row) => sum + (row.distanceKilometres ?? 0),
            0,
          ),
          totalActiveEnergyKilocalories: rows.reduce(
            (sum, row) => sum + (row.activeEnergyKilocalories ?? 0),
            0,
          ),
          byActivityType,
        };
      },
      Effect.mapError(databaseError("Could not summarize workouts")),
    );

    const values = (payload: WorkoutPayload, now: DateTime.Utc) => ({
      activity_type: payload.activityType.trim(),
      status: payload.status,
      start_date: payload.startDate,
      end_date: instantIso(localTimestampMillis(payload.startDate) + payload.durationMinutes * 60000),
      duration_minutes: payload.durationMinutes,
      source_name: "Manual",
      indoor: payload.indoor ?? false,
      distance_kilometres: payload.distanceKilometres ?? null,
      notes: payload.notes?.trim() || null,
      imported: false,
      updated_at: DateTime.formatIso(now),
    });

    const insert = SqlSchema.findOne({
      Request: WorkoutPayload,
      Result: workoutRow,
      execute: (payload) => Effect.gen(function* () {
        const id = yield* random.uuidV7();
        const now = yield* DateTime.now;
        return yield* sql`INSERT INTO workouts ${sql.insert({ id, ...values(payload, now) })} RETURNING ${columns}`;
      }),
    });
    const create = Effect.fn("Workouts.create")((payload: WorkoutPayload) =>
      insert(payload).pipe(
        Effect.map((row) => row.workout),
        Effect.mapError(databaseError("Could not create workout")),
      ),
    );

    const updateRow = SqlSchema.findOneOption({
      Request: UpdateWorkoutRequest,
      Result: workoutRow,
      execute: ({ id, payload }) =>
        sql`UPDATE workouts SET
              activity_type = COALESCE(${payload.activityType?.trim() ?? null}, activity_type),
              status = COALESCE(${payload.status ?? null}, status),
              start_date = COALESCE(${payload.startDate ?? null}::timestamptz, start_date),
              end_date = COALESCE(${payload.startDate ?? null}::timestamptz, start_date)
                + COALESCE(
                    make_interval(secs => ${payload.durationMinutes ?? null}::double precision * 60),
                    end_date - start_date
                  ),
              duration_minutes = COALESCE(${payload.durationMinutes ?? null}, duration_minutes),
              indoor = COALESCE(${payload.indoor ?? null}, indoor),
              distance_kilometres = CASE WHEN ${payload.distanceKilometres !== undefined}
                THEN ${payload.distanceKilometres ?? null}::double precision ELSE distance_kilometres END,
              notes = CASE WHEN ${payload.notes !== undefined}
                THEN ${payload.notes?.trim() || null}::text ELSE notes END,
              updated_at = NOW()
            WHERE id = ${id} RETURNING ${columns}`,
    });
    const update = Effect.fn("Workouts.update")(
      ({
        id,
        payload,
      }: typeof UpdateWorkoutRequest.Type) =>
        updateRow({ id, payload }).pipe(
          Effect.map(Option.map((row) => row.workout)),
          Effect.map(Option.getOrUndefined),
          Effect.mapError(databaseError("Could not update workout")),
        ),
    );

    const importWorkouts = Effect.fn("Workouts.import")(
      (items: ReadonlyArray<Workout>) =>
        sql
          .withTransaction(
            Effect.gen(function* () {
              if (!items.length) return { imported: 0, plansReplaced: 0 };
              // Serialize imports so concurrent re-imports cannot consume the same planned session.
              yield* sql`LOCK TABLE workouts IN SHARE ROW EXCLUSIVE MODE`;
              const existing = yield* sql<{
                id: string;
              }>`SELECT id FROM workouts WHERE imported = TRUE`;
              const existingIds = new Set(existing.map((row) => row.id));
              const planned = yield* sql<{
                workout: unknown;
              }>`SELECT ${columns} FROM workouts WHERE status = 'planned' AND imported = FALSE`.pipe(
                Effect.flatMap(decodeRows),
              );
              const used = new Set<string>();
              for (const workout of items) {
                const plan = existingIds.has(workout.id)
                  ? undefined
                  : findMatchingPlan(workout, planned, used);
                if (plan) {
                  used.add(plan.id);
                  yield* sql`DELETE FROM workouts WHERE id = ${plan.id}`;
                }
                // A repeat import refreshes source data without undoing planner changes to the schedule or status.
                yield* sql`INSERT INTO workouts ${sql.insert({
                  id: workout.id,
                  activity_type: workout.activityType,
                  status: "completed",
                  start_date: workout.startDate,
                  end_date: workout.endDate,
                  duration_minutes: workout.durationMinutes,
                  source_name: workout.sourceName,
                  indoor: workout.indoor,
                  distance_kilometres: workout.distanceKilometres ?? null,
                  active_energy_kilocalories:
                    workout.activeEnergyKilocalories ?? null,
                  heart_rate_average: workout.heartRate?.average ?? null,
                  heart_rate_minimum: workout.heartRate?.minimum ?? null,
                  heart_rate_maximum: workout.heartRate?.maximum ?? null,
                  notes: workout.notes ?? plan?.notes ?? null,
                  imported: true,
                })} ON CONFLICT (id) DO UPDATE SET
           activity_type = excluded.activity_type, source_name = excluded.source_name,
          indoor = excluded.indoor, imported = TRUE, updated_at = NOW(),
          distance_kilometres = coalesce(excluded.distance_kilometres, workouts.distance_kilometres),
          active_energy_kilocalories = coalesce(excluded.active_energy_kilocalories, workouts.active_energy_kilocalories),
          heart_rate_average = coalesce(excluded.heart_rate_average, workouts.heart_rate_average),
          heart_rate_minimum = coalesce(excluded.heart_rate_minimum, workouts.heart_rate_minimum),
          heart_rate_maximum = coalesce(excluded.heart_rate_maximum, workouts.heart_rate_maximum)`;
                existingIds.add(workout.id);
              }
              return { imported: items.length, plansReplaced: used.size };
            }),
          )
          .pipe(Effect.mapError(databaseError("Could not import workouts"))),
    );

    const removeQuery = SqlSchema.findAll({
      Request: WorkoutIdParams,
      Result: WorkoutIdParams,
      execute: ({ id }) =>
        sql`DELETE FROM workouts WHERE id = ${id} RETURNING id`,
    });
    const remove = Effect.fn("Workouts.remove")(
      (input: { readonly id: string }) =>
        removeQuery(input).pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.mapError(databaseError("Could not delete workout")),
        ),
    );

    return {
      get,
      search,
      schedule,
      overview,
      listActivityTypes,
      list,
      summary,
      create,
      update,
      remove,
      import: importWorkouts,
    };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
  static readonly layer = this.baseLayer.pipe(Layer.provide(DatabaseLive));
  static readonly testLayer = this.baseLayer.pipe(Layer.provide(DatabaseTest));
}
