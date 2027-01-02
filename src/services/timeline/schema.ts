import { Schema } from "effect";
import { localTimestampMillis, PlannerDay } from "@/lib/planner-date";
import { GoalType, Project, ProjectPayload } from "@/services/projects/schema";

export const LabelPayload = Schema.Struct({
  goalType: Schema.optional(GoalType),
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(100)),
  goalMinutes: ProjectPayload.fields.goalMinutes,
  weeklyGoalMinutes: ProjectPayload.fields.weeklyGoalMinutes,
  color: ProjectPayload.fields.color,
}).annotate({ identifier: "TimeLabelPayload" });
export const TimeLabel = Schema.Struct({
  id: Schema.String,
  ...LabelPayload.fields,
  name: ProjectPayload.fields.name,
  goalType: GoalType,
  archived: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "TimeLabel" });
export const TimelineTimestamp = Schema.String.check(
  Schema.makeFilter(
    (value) =>
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(
        value,
      ) &&
      Schema.is(PlannerDay)(value.slice(0, 10)) &&
      Number.isFinite(localTimestampMillis(value)),
  ),
).annotate({ identifier: "TimeTimestamp" });
export const TimerTarget = Schema.Struct({
  referenceType: Schema.Literals(["task", "project"]),
  referenceId: Schema.NonEmptyString,
}).annotate({ identifier: "TimerTarget" });
const BlockReference = Schema.Struct({
  referenceType: Schema.NullOr(TimerTarget.fields.referenceType),
  referenceId: Schema.NullOr(TimerTarget.fields.referenceId),
});
const hasConsistentReference = ({ referenceType, referenceId }: typeof BlockReference.Type) =>
  (referenceType === null) === (referenceId === null);
export const BlockPayload = Schema.Struct({
  ...BlockReference.fields,
  startTime: TimelineTimestamp,
  endTime: Schema.NullOr(TimelineTimestamp),
  notes: Schema.String,
})
  .check(
    Schema.makeFilter(hasConsistentReference, { message: "Choose a project or a task." }),
    Schema.makeFilter(
      (value) =>
        value.endTime === null ||
        localTimestampMillis(value.endTime) > localTimestampMillis(value.startTime),
    ),
  )
  .annotate({ identifier: "TimeBlockPayload" });
export const TimeBlock = Schema.Struct({
  id: Schema.String,
  ...BlockPayload.fields,
}).check(Schema.makeFilter(hasConsistentReference)).annotate({ identifier: "TimeBlock" });
export const TimeId = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "TimeId",
});
export const TimelineListRequest = Schema.Struct({}).annotate({
  identifier: "TimelineListRequest",
});
export const TimelineQueryArgs = Schema.Struct({
  scope: Schema.Literals(["all", "running"]),
}).annotate({ identifier: "TimelineQueryArgs" });

export const TimelineData = Schema.Struct({
  projects: Schema.Array(Project),
  blocks: Schema.Array(TimeBlock),
}).annotate({ identifier: "TimelineData" });

export const TimeBlockListRequest = Schema.Struct({
  runningOnly: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "TimeBlockListRequest" });
export const TimelineBlockWrite = Schema.Struct({
  id: Schema.String,
  payload: BlockPayload,
}).annotate({ identifier: "TimelineBlockWrite" });
export const RunningBlockStart = Schema.Struct({
  startTime: TimelineTimestamp,
}).annotate({ identifier: "RunningBlockStart" });
export const StartTimerPayload = Schema.Struct({
  ...TimerTarget.fields,
  confirmMaximum: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "StartTimerPayload" });
export class TimelineError extends Schema.TaggedError<TimelineError, { readonly brand: unique symbol }>()(
  "TimelineError",
  {
    message: Schema.String,
    maximumReached: Schema.optional(Schema.Boolean),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
export const blockReferenceValue = (type: string | null, id: string | null) =>
  type && id ? `${type}:${id}` : "";
export const decodeBlockForm = (values: Record<string, string>) => {
  const reference = values.reference ?? "";
  const separator = reference.indexOf(":");
  return Schema.decodeUnknownEffect(BlockPayload)({
    referenceType: reference === "" ? null : reference.slice(0, separator),
    referenceId: reference === "" ? null : reference.slice(separator + 1),
    startTime: values.startTime,
    endTime: values.endTime || null,
    notes: values.notes?.trim() ?? "",
  });
};
export type TimeLabel = typeof TimeLabel.Type;
export type TimeBlock = typeof TimeBlock.Type;
export type LabelPayload = typeof LabelPayload.Type;
export type BlockPayload = typeof BlockPayload.Type;
