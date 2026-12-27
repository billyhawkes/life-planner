import { Clock, Effect, Option, Stream } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { instantIso } from "@/lib/planner-date";
import { Workouts } from "./index";
import { readHealthArchive } from "./health-import";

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
          return schedule.days.filter((entry) => day === undefined || entry.date === day);
        }).pipe(Effect.mapError(internalServerError)),
      )
      .handle("workoutOverview", ({ query }) =>
        Effect.gen(function* () {
          const service = yield* Workouts;
          const now = yield* Clock.currentTimeMillis;
          const overview = yield* service.overview({
            activityType: query.activity,
            after: query.range === "all" ? undefined : instantIso(now - Number(query.range) * 86400000),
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
          const parsed = yield* payload.pipe(
            Stream.mapEffect((part) => part._tag === "File" && part.key === "archive" && part.name.toLowerCase().endsWith(".zip")
              ? readHealthArchive(part.content).pipe(Effect.mapError(() => new HttpApiError.BadRequest({})))
              : Effect.fail(new HttpApiError.BadRequest({}))),
            Stream.runHead,
            Effect.mapError(() => new HttpApiError.BadRequest({})),
          );
          if (Option.isNone(parsed)) return yield* new HttpApiError.BadRequest({});
          const workouts = parsed.value;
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
