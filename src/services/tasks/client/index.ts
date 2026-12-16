import { Effect, Schema } from "effect";
import { Command, Component, Query, UiSchema } from "effect/ui";
import { PlannerHttp } from "@/lib/api-client";
import { decodeTaskForm, Task, TaskIdParams, UpdateTaskRequest } from "../schema";

export class TaskQuery extends Query.Service<TaskQuery>()("TaskQuery", {
  args: {},
  success: Schema.Array(Task),
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, (http) => () =>
      http.tasks.listTasks().pipe(Effect.mapError(() => "Could not load tasks.")),
    ),
  );
}

export const RetryTasks = Command.make(
  "RetryTasks",
  { args: {} },
  () => TaskQuery.invalidate().pipe(Effect.as(Component.noop)),
);

export const TaskWrite = UiSchema.TaggedEnum({
  Save: {
    id: Schema.NullOr(Schema.String),
    fields: Schema.Record(Schema.String, Schema.String),
  },
  UpdateTask: UpdateTaskRequest.fields,
  Delete: TaskIdParams.fields,
});

export class MutateTask extends Command.Service<MutateTask>()("MutateTask", {
  args: { action: TaskWrite },
  success: Schema.String,
  error: Schema.String,
  invalidates: () => [TaskQuery],
  optimistic: ({ action }) => {
    if (action._tag !== "UpdateTask" || action.payload.completed === undefined)
      return [];
    const { id, payload: { completed } } = action;
    // Date placement and list ordering come from the server.
    return [
      TaskQuery.patch({}, (tasks) =>
        tasks.map((task) => task.id === id ? { ...task, completed } : task),
      ),
    ];
  },
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ tasks }) => ({ action }) =>
      Effect.gen(function* () {
        switch (action._tag) {
          case "Save": {
            const { id, fields } = action;
            const payload = yield* decodeTaskForm(fields);
            if (id) yield* tasks.updateTask({ params: { id }, payload });
            else yield* tasks.createTask({ payload });
            break;
          }
          case "UpdateTask":
            yield* tasks.updateTask({ params: { id: action.id }, payload: action.payload });
            break;
          case "Delete":
            yield* tasks.deleteTask({ params: { id: action.id } });
            break;
        }
        return "";
      }).pipe(
        Effect.mapError((error) =>
          error._tag === "SchemaError"
            ? "Check the entered values and try again."
            : "The change could not be saved. Please try again.",
        ),
      ),
    ),
  );
}
