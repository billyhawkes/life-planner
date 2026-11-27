import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { AppApi } from "@/api";
import { Workouts } from "./index";
import { readHealthArchive } from "./health-import";

const internalServerError = () => new HttpApiError.InternalServerError({});

export const workoutsHandler = HttpApiBuilder.group(
  AppApi,
  "workouts",
  (handlers) =>
    handlers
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
