import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { BlockPayload } from "@/services/timeline/schema";

const Kind = Schema.Literals([
  "task",
  "habit",
  "goal",
  "workout",
  "block",
  "label",
]);

export const DeleteTarget = Schema.Struct({
  kind: Kind,
  id: Schema.NonEmptyString,
}).annotate({ identifier: "PlannerDeleteTarget" });
export type DeleteTarget = typeof DeleteTarget.Type;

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

export const Action = UiSchema.TaggedEnum({
  Save: { editor: Editor },
  AdjustBlock: { id: Schema.String, payload: BlockPayload },
  Delete: DeleteTarget.fields,
  CompleteTask: { id: Schema.String, completed: Schema.Boolean },
  CompleteHabit: {
    id: Schema.String,
    date: Schema.String,
    completed: Schema.Boolean,
  },
  Start: { labelId: Schema.String, confirmMaximum: Schema.Boolean },
  Stop: { id: Schema.String },
  CancelTimer: { id: Schema.String },
  Import: { file: Schema.instanceOf(File) },
});
export type Action = typeof Action.Type;

export class PlannerMutationError extends Schema.TaggedError<PlannerMutationError>()(
  "PlannerMutationError",
  { message: Schema.String, maximumReached: Schema.optional(Schema.Boolean) },
) {}
