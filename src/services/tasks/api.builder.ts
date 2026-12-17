import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Tasks } from "./index";

const internalServerError = () => new HttpApiError.InternalServerError({});

export const tasksHandler = HttpApiBuilder.group(LifePlannerApi, "tasks", (handlers) =>
  handlers
    .handle("listTasks", () =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        return yield* tasks.list({}).pipe(Effect.mapError(internalServerError));
      }),
    )
    .handle("createTask", ({ payload }) =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        return yield* tasks
          .create({ payload })
          .pipe(Effect.mapError(internalServerError));
      }),
    )
    .handle("updateTask", ({ params, payload }) =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        const task = yield* tasks
          .update({ id: params.id, payload })
          .pipe(Effect.mapError(internalServerError));
        if (!task) return yield* new HttpApiError.NotFound({});
        return task;
      }),
    )
    .handle("completeTask", ({ params, payload }) =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        const task = yield* tasks
          .update({ id: params.id, payload })
          .pipe(Effect.mapError(internalServerError));
        if (!task) return yield* new HttpApiError.NotFound({});
        return task;
      }),
    )
    .handle("deleteTask", ({ params }) =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        if (
          !(yield* tasks
            .remove(params)
            .pipe(Effect.mapError(internalServerError)))
        )
          return yield* new HttpApiError.NotFound({});
      }),
    ),
);
