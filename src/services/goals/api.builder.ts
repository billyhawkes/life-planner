import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Goals } from "./index";

const apiError = () => new HttpApiError.InternalServerError({});

export const goalsHandler = HttpApiBuilder.group(LifePlannerApi, "goals", (handlers) =>
  handlers
    .handle("createGoal", ({ payload }) =>
      Effect.flatMap(Goals, (goals) => goals.create({ payload })).pipe(
        Effect.mapError(apiError),
      ),
    )
    .handle("updateGoal", ({ params, payload }) =>
      Effect.gen(function* () {
        const goals = yield* Goals;
        const goal = yield* goals
          .update({ ...params, payload })
          .pipe(Effect.mapError(apiError));
        if (!goal) return yield* new HttpApiError.NotFound({});
        return goal;
      }),
    )
    .handle("deleteGoal", ({ params }) =>
      Effect.gen(function* () {
        const goals = yield* Goals;
        if (!(yield* goals.remove(params).pipe(Effect.mapError(apiError))))
          return yield* new HttpApiError.NotFound({});
      }),
    ),
);
