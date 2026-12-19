import { Schema } from "effect";
import { PlannerDay } from "@/lib/planner-date";

export const TaskDate = PlannerDay.annotate({ identifier: "TaskDate" });
const TaskProjectId = Schema.NullOr(Schema.NonEmptyString).annotate({
  identifier: "TaskProjectId",
});
export const ListTasksRequest = Schema.Struct({
  projectId: Schema.optionalKey(Schema.NonEmptyString),
}).annotate({ identifier: "ListTasksRequest" });
export const TaskCompletion = Schema.Struct({
  completed: Schema.Boolean,
}).annotate({ identifier: "TaskCompletion" });
export const TaskPayload = Schema.Struct({
  title: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
  date: Schema.NullOr(TaskDate),
  notes: Schema.String.check(Schema.isMaxLength(2000)),
  projectId: Schema.optional(TaskProjectId),
  completed: Schema.optionalKey(TaskCompletion.fields.completed),
}).annotate({ identifier: "TaskPayload" });
export const Task = Schema.Struct({
  id: Schema.String,
  ...TaskPayload.fields,
  projectId: TaskProjectId,
  completed: Schema.Boolean,
}).annotate({ identifier: "Task" });
export const TaskIdParams = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "TaskIdParams",
});
export const TaskUpdate = Schema.Struct({
  title: Schema.optional(TaskPayload.fields.title),
  date: Schema.optional(TaskPayload.fields.date),
  notes: Schema.optional(TaskPayload.fields.notes),
  projectId: Schema.optional(TaskProjectId),
  completed: Schema.optional(TaskCompletion.fields.completed),
}).annotate({ identifier: "TaskUpdate" });
export const UpdateTaskRequest = Schema.Struct({
  ...TaskIdParams.fields,
  payload: TaskUpdate,
}).annotate({ identifier: "UpdateTaskRequest" });
export const decodeTaskForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(TaskPayload)({
    title: values.title?.trim(),
    date: values.date || null,
    notes: values.notes ?? "",
    projectId: values.projectId || null,
    ...(values.completed === undefined ? {} : {
      completed: values.completed === "true" ? true
        : values.completed === "false" ? false
        : values.completed,
    }),
  });
export const decodeTaskCompletion = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(TaskCompletion)({
    completed:
      values.completed === "true"
        ? true
        : values.completed === "false"
          ? false
          : undefined,
  });
export class TaskDataError extends Schema.TaggedError<TaskDataError>()(
  "TaskDataError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}
export type Task = typeof Task.Type;
export type TaskPayload = typeof TaskPayload.Type;
