import { Schema } from "effect";
import { HabitDate } from "@/services/habits/schema";

export const GoalType = Schema.Literals(["minimum", "maximum"]).annotate({
  identifier: "TimeGoalType",
});
export const LabelPayload = Schema.Struct({
  goalType: Schema.optional(GoalType),
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(100)),
  goalMinutes: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 1440 }),
  ),
  weeklyGoalMinutes: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 10080 }),
  ),
  color: Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/)),
}).annotate({ identifier: "TimeLabelPayload" });
export const TimeLabel = Schema.Struct({
  id: Schema.String,
  ...LabelPayload.fields,
  goalType: GoalType,
  archived: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "TimeLabel" });
export const TimelineTimestamp = Schema.String.check(
  Schema.makeFilter(
    (value) =>
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(
        value,
      ) &&
      Schema.is(HabitDate)(value.slice(0, 10)) &&
      Number.isFinite(Date.parse(value)),
  ),
).annotate({ identifier: "TimeTimestamp" });
export const BlockPayload = Schema.Struct({
  labelId: Schema.String.check(Schema.isMinLength(1)),
  startTime: TimelineTimestamp,
  endTime: Schema.NullOr(TimelineTimestamp),
  notes: Schema.String.check(Schema.isMaxLength(2000)),
})
  .check(
    Schema.makeFilter(
      (value) =>
        value.endTime === null ||
        Date.parse(value.endTime) > Date.parse(value.startTime),
    ),
  )
  .annotate({ identifier: "TimeBlockPayload" });
export const TimeBlock = Schema.Struct({
  id: Schema.String,
  ...BlockPayload.fields,
}).annotate({ identifier: "TimeBlock" });
export const TimeId = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "TimeId",
});
export const TimelineListRequest = Schema.Struct({}).annotate({
  identifier: "TimelineListRequest",
});
export const TimeBlockListRequest = Schema.Struct({
  runningOnly: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "TimeBlockListRequest" });
export const TimelineLabelWrite = Schema.Struct({
  id: Schema.String,
  payload: LabelPayload,
}).annotate({ identifier: "TimelineLabelWrite" });
export const TimelineBlockWrite = Schema.Struct({
  id: Schema.String,
  payload: BlockPayload,
}).annotate({ identifier: "TimelineBlockWrite" });
export const RunningBlockStart = Schema.Struct({
  startTime: TimelineTimestamp,
}).annotate({ identifier: "RunningBlockStart" });
export const StartTimerPayload = Schema.Struct({
  labelId: Schema.String.check(Schema.isMinLength(1)),
  confirmMaximum: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "StartTimerPayload" });
export class TimelineError extends Schema.TaggedError<TimelineError>()(
  "TimelineError",
  {
    message: Schema.String,
    maximumReached: Schema.optional(Schema.Boolean),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
export const decodeLabelForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(LabelPayload)({
    name: values.name?.trim(),
    goalType: values.goalType ?? "minimum",
    goalMinutes: Number(values.goalMinutes),
    weeklyGoalMinutes: Number(values.weeklyGoalMinutes ?? "0"),
    color: values.color,
  });
export const decodeBlockForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(BlockPayload)({
    labelId: values.labelId,
    startTime: values.startTime,
    endTime: values.endTime || null,
    notes: values.notes?.trim() ?? "",
  });
export type TimeLabel = typeof TimeLabel.Type;
export type TimeBlock = typeof TimeBlock.Type;
export type LabelPayload = typeof LabelPayload.Type;
export type BlockPayload = typeof BlockPayload.Type;
