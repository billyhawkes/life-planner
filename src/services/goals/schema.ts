import { Schema } from "effect";
import { Status } from "@/lib/status";

export const GoalPayload = Schema.Struct({
  title: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
  notes: Schema.String.check(Schema.isMaxLength(2000)),
  status: Status,
}).annotate({ identifier: "GoalPayload" });

export const Goal = Schema.Struct({
  id: Schema.String,
  ...GoalPayload.fields,
}).annotate({ identifier: "Goal" });
export type Goal = typeof Goal.Type;

export const GoalId = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "GoalId",
});
export const decodeGoalForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(GoalPayload)({
    title: values.title?.trim(),
    notes: values.notes?.trim() ?? "",
    status: values.status ?? "todo",
  });

export class GoalDataError extends Schema.TaggedError<GoalDataError, { readonly brand: unique symbol }>()(
  "GoalDataError",
  { message: Schema.String, cause: Schema.Defect() },
) {}
