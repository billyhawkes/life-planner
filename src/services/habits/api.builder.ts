import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Habits } from "./index";

const internalServerError = () => new HttpApiError.InternalServerError({});

export const habitsHandler = HttpApiBuilder.group(
  LifePlannerApi,
  "habits",
  (handlers) =>
    handlers
      .handle("scheduleHabits", ({ query }) =>
        Effect.flatMap(Habits, (service) =>
          service.schedule(query).pipe(Effect.mapError(internalServerError)),
        ),
      )
      .handle("deleteHabit", ({ params }) =>
        Effect.gen(function* () {
          const habits = yield* Habits;
          const removed = yield* habits
            .remove(params)
            .pipe(Effect.mapError(internalServerError));
          if (!removed) return yield* new HttpApiError.NotFound({});
        }),
      )
      .handle("listHabits", () =>
        Effect.gen(function* () {
          const habits = yield* Habits;
          return yield* habits
            .list({})
            .pipe(Effect.mapError(internalServerError));
        }),
      )
      .handle("createHabit", ({ payload }) =>
        Effect.gen(function* () {
          const habits = yield* Habits;
          return yield* habits
            .create({ payload })
            .pipe(Effect.mapError(internalServerError));
        }),
      )
      .handle("updateHabit", ({ params, payload }) =>
        Effect.gen(function* () {
          const habits = yield* Habits;
          const habit = yield* habits
            .update({ id: params.id, payload })
            .pipe(Effect.mapError(internalServerError));
          if (!habit) return yield* new HttpApiError.NotFound({});
          return habit;
        }),
      )
      .handle("completeHabit", ({ params, payload }) =>
        Effect.gen(function* () {
          const habits = yield* Habits;
          const completion = yield* habits
            .setCompletion({ id: params.id, payload })
            .pipe(Effect.mapError(internalServerError));
          if (!completion) return yield* new HttpApiError.NotFound({});
          return completion;
        }),
      ),
);
