import { Clock, Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Workouts } from "./index";
import { readHealthArchive } from "./health-import";
import { dateKey } from "./helpers";

const internalServerError = () => new HttpApiError.InternalServerError({});

export const workoutsHandler = HttpApiBuilder.group(
  LifePlannerApi,
  "workouts",
  (handlers) =>
    handlers
      .handle("scheduleWorkouts", ({ query }) =>
        Effect.gen(function* () {
          const service = yield* Workouts;
          const { day, ...options } = query;
          const schedule = yield* service.schedule(day ? { ...options, week: day } : options);
          return schedule.days
            .map(({ date, workouts }) => ({ date: dateKey(date), workouts }))
            .filter((entry) => day === undefined || entry.date === day);
        }).pipe(Effect.mapError(internalServerError)),
      )
      .handle("workoutOverview", ({ query }) =>
        Effect.gen(function* () {
          const service = yield* Workouts;
          const now = yield* Clock.currentTimeMillis;
          const overview = yield* service.overview({
            activityType: query.activity,
            after: query.range === "all" ? undefined : new Date(now - Number(query.range) * 86400000).toISOString(),
          });
          return {
            ...overview,
            currentPace: overview.currentPace ?? null,
            recentWorkouts: yield* service.list({ limit: 500 }),
            activityTypes: (yield* service.listActivityTypes({})).map(({ activityType }) => activityType),
          };
        }).pipe(Effect.mapError(internalServerError)),
      )
      .handle("importArchive", ({ payload }) =>
        Effect.gen(function* () {
          if (!payload.archive?.name.toLowerCase().endsWith(".zip"))
            return yield* new HttpApiError.BadRequest({});
          const workouts = yield* readHealthArchive(payload.archive).pipe(
            Effect.mapError(() => new HttpApiError.BadRequest({})),
          );
          const service = yield* Workouts;
          return yield* service
            .import(workouts)
            .pipe(Effect.mapError(internalServerError));
        }),
      )
      .handle("importWorkouts", ({ payload }) =>
        Effect.flatMap(Workouts, (service) =>
          service.import(payload).pipe(Effect.mapError(internalServerError)),
        ),
      )
      .handle("deleteWorkout", ({ params }) =>
        Effect.gen(function* () {
          const workouts = yield* Workouts;
          const removed = yield* workouts
            .remove(params)
            .pipe(Effect.mapError(internalServerError));
          if (!removed) return yield* new HttpApiError.NotFound({});
        }),
      )
      .handle("listWorkouts", ({ query }) =>
        Effect.gen(function* () {
          const workouts = yield* Workouts;
          return yield* workouts
            .list(query)
            .pipe(Effect.mapError(internalServerError));
        }),
      )
      .handle("createWorkout", ({ payload }) =>
        Effect.gen(function* () {
          const workouts = yield* Workouts;
          return yield* workouts
            .create(payload)
            .pipe(Effect.mapError(internalServerError));
        }),
      )
      .handle("updateWorkout", ({ params, payload }) =>
        Effect.gen(function* () {
          const workouts = yield* Workouts;
          const workout = yield* workouts
            .update({ id: params.id, payload })
            .pipe(Effect.mapError(internalServerError));
          if (!workout) return yield* new HttpApiError.NotFound({});
          return workout;
        }),
      )
      .handle("summarizeWorkouts", ({ query }) =>
        Effect.gen(function* () {
          const workouts = yield* Workouts;
          return yield* workouts
            .summary(query)
            .pipe(Effect.mapError(internalServerError));
        }),
      ),
);
