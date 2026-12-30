import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { PlannerDay } from "@/lib/planner-date";
import { BlockPayload, TimerTarget } from "@/services/timeline/schema";
import { Status } from "@/lib/status";
import { UpdateWorkoutRequest } from "@/services/workouts/schema";
import { noTaskType, UpdateTaskRequest, type Task } from "@/services/tasks/schema";

const Kind = Schema.Literals([
  "task",
  "note",
  "habit",
  "project",
  "workout",
  "block",
]);

export const DeleteTarget = Schema.Struct({
  kind: Kind,
  id: Schema.NonEmptyString,
}).annotate({ identifier: "PlannerDeleteTarget" });
export type DeleteTarget = typeof DeleteTarget.Type;

export const recordKey = (kind: DeleteTarget["kind"], id: string) => `${kind}:${id}`;

export const deleteTargetFor = ({
  kind,
  id,
}: Editor): DeleteTarget | undefined => (id ? { kind, id } : undefined);

export const Editor = Schema.Struct({
  kind: Kind,
  id: Schema.NullOr(Schema.String),
  fields: Schema.Record(Schema.String, Schema.String),
}).annotate({ identifier: "PlannerEditor" });
export type Editor = typeof Editor.Type;

export const taskEditor = (task: Task) => ({
  kind: "task" as const,
  id: task.id,
  fields: {
    title: task.title,
    date: task.date ?? "",
    notes: task.notes,
    projectId: task.projectId ?? "",
    status: task.status,
    type: task.type ?? noTaskType,
  },
});

export const Action = UiSchema.TaggedEnum({
  Save: { editor: Editor },
  AdjustBlock: { id: Schema.String, payload: BlockPayload },
  Delete: DeleteTarget.fields,
  UpdateTask: UpdateTaskRequest.fields,
  UpdateProjectStatus: { id: Schema.String, status: Status },
  CompleteHabit: {
    id: Schema.String,
    date: Schema.String,
    completed: Schema.Boolean,
  },
  UpdateWorkout: { ...UpdateWorkoutRequest.fields, moveTo: Schema.optional(PlannerDay) },
  Start: { ...TimerTarget.fields, confirmMaximum: Schema.Boolean },
  Stop: { id: Schema.String },
  CancelTimer: { id: Schema.String },
});
export type Action = typeof Action.Type;

export const backgroundRecordKey = (action: Action) => {
  switch (action._tag) {
    case "UpdateTask": return recordKey("task", action.id);
    case "UpdateProjectStatus": return recordKey("project", action.id);
    case "UpdateWorkout": return recordKey("workout", action.id);
    case "CompleteHabit": return recordKey("habit", action.id);
    default: return undefined;
  }
};

export class PlannerMutationError extends Schema.TaggedError<PlannerMutationError, { readonly brand: unique symbol }>()(
  "PlannerMutationError",
  { message: Schema.String, maximumReached: Schema.optional(Schema.Boolean) },
) {}
