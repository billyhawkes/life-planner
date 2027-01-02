import { Schema } from "effect";
import { Description, emptyDescription } from "@/lib/description";
import { PlannerDay } from "@/lib/planner-date";
import { Status } from "@/lib/status";

export const TaskDate = PlannerDay.annotate({ identifier: "TaskDate" });
const TaskProjectId = Schema.NullOr(Schema.NonEmptyString).annotate({
  identifier: "TaskProjectId",
});
export const ListTasksRequest = Schema.Struct({
  projectId: Schema.optionalKey(Schema.NonEmptyString),
}).annotate({ identifier: "ListTasksRequest" });
export const TaskType = Schema.Literals(["feature", "bug", "chore", "improvement"])
  .annotate({ identifier: "TaskType" });
const OptionalTaskType = Schema.NullOr(TaskType);
export const noTaskType = "no-type";
export const taskTypes = {
  feature: "Feature",
  bug: "Bug",
  chore: "Chore",
  improvement: "Improvement",
};

export const TaskPayload = Schema.Struct({
  title: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
  date: Schema.NullOr(TaskDate),
  notes: Description,
  projectId: Schema.optionalKey(TaskProjectId),
  status: Schema.optionalKey(Status),
  type: Schema.optionalKey(OptionalTaskType),
}).annotate({ identifier: "TaskPayload" });
export const Task = Schema.Struct({
  id: Schema.String,
  ...TaskPayload.fields,
  projectId: TaskProjectId,
  status: Status,
  type: OptionalTaskType,
}).annotate({ identifier: "Task" });
export const TaskIdParams = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "TaskIdParams",
});
export const TaskUpdate = Schema.Struct({
  title: Schema.optionalKey(TaskPayload.fields.title),
  date: Schema.optionalKey(TaskPayload.fields.date),
  notes: Schema.optionalKey(TaskPayload.fields.notes),
  projectId: Schema.optionalKey(TaskProjectId),
  status: Schema.optionalKey(Status),
  type: Schema.optionalKey(OptionalTaskType),
}).annotate({ identifier: "TaskUpdate" });
export const UpdateTaskRequest = Schema.Struct({
  ...TaskIdParams.fields,
  payload: TaskUpdate,
}).annotate({ identifier: "UpdateTaskRequest" });
export const decodeTaskForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(TaskPayload)({
    title: values.title?.trim(),
    date: values.date || null,
    notes: values.notes || emptyDescription,
    projectId: values.projectId || null,
    ...(values.status === undefined ? {} : { status: values.status }),
    ...(values.type === undefined ? {} : { type: values.type === noTaskType ? null : values.type }),
  });

export class TaskDataError extends Schema.TaggedError<TaskDataError, { readonly brand: unique symbol }>()(
  "TaskDataError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}
export type Task = typeof Task.Type;
export type TaskPayload = typeof TaskPayload.Type;
