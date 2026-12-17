import { Schema } from "effect";
import { localTimestampMillis, PlannerDay } from "@/lib/planner-date";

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
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
  goalType: GoalType,
  archived: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "TimeLabel" });
export const projectStatuses = {
  planned: "Not started",
  active: "In progress",
  achieved: "Achieved",
} as const;
const ProjectStatus = Schema.Literals(["planned", "active", "achieved"])
  .annotate({ identifier: "ProjectStatus" });
export const defaultProjectColor = "#327b68";
export const ProjectPayload = Schema.Struct({
  name: TimeLabel.fields.name,
  status: ProjectStatus,
  notes: Schema.String.check(Schema.isMaxLength(2000)),
  goalType: GoalType,
  goalMinutes: LabelPayload.fields.goalMinutes,
  weeklyGoalMinutes: LabelPayload.fields.weeklyGoalMinutes,
  color: LabelPayload.fields.color,
}).annotate({ identifier: "ProjectPayload" });
export const Project = Schema.Struct({
  id: Schema.String,
  ...ProjectPayload.fields,
  archived: Schema.Boolean,
}).annotate({ identifier: "Project" });
export type Project = typeof Project.Type;
export type ProjectPayload = typeof ProjectPayload.Type;
// Legacy time-label writes can change tracking fields without overwriting
// the project's status or notes.
export const ProjectWrite = Schema.Struct({
  ...ProjectPayload.fields,
  notes: Schema.optional(ProjectPayload.fields.notes),
  status: Schema.optional(ProjectStatus),
}).annotate({ identifier: "ProjectWrite" });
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
        localTimestampMillis(value.endTime) > localTimestampMillis(value.startTime),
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
export const TimelineProjectUpdate = Schema.Struct({
  id: Schema.String,
  payload: ProjectWrite,
}).annotate({ identifier: "TimelineProjectUpdate" });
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
export const decodeProjectForm = (values: Readonly<Record<string, string>>) =>
  Schema.decodeUnknownEffect(ProjectPayload)({
    name: values.name?.trim(),
    status: values.status ?? "planned",
    notes: values.notes?.trim() ?? "",
    goalType: values.goalType ?? "minimum",
    goalMinutes: Number(values.goalMinutes ?? "0"),
    weeklyGoalMinutes: Number(values.weeklyGoalMinutes ?? "0"),
    color: values.color || defaultProjectColor,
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
