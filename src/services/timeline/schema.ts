import { Schema } from "effect";
import { Description, emptyDescription } from "@/lib/description";
import { localTimestampMillis, PlannerDay } from "@/lib/planner-date";
import { LucideIconName } from "@/lib/lucide-icon";
import { Status } from "@/lib/status";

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
export const defaultProjectColor = "#327b68";
export const defaultProjectIcon = "folder-open";
const ProjectSettings = Schema.Struct({
  goalType: GoalType,
  goalMinutes: LabelPayload.fields.goalMinutes,
  weeklyGoalMinutes: LabelPayload.fields.weeklyGoalMinutes,
  color: LabelPayload.fields.color,
  icon: Schema.optionalKey(LucideIconName),
}).annotate({ identifier: "ProjectSettings" });
export const ProjectPayload = Schema.Struct({
  name: TimeLabel.fields.name,
  status: Status,
  notes: Description,
  ...ProjectSettings.fields,
}).annotate({ identifier: "ProjectPayload" });
export const Project = Schema.Struct({
  id: Schema.String,
  ...ProjectPayload.fields,
  icon: LucideIconName,
  archived: Schema.Boolean,
}).annotate({ identifier: "Project" });
export type Project = typeof Project.Type;
export type ProjectPayload = typeof ProjectPayload.Type;
export const ProjectUpdate = Schema.Struct({
  name: Schema.optionalKey(ProjectPayload.fields.name),
  status: Schema.optionalKey(Status),
  notes: Schema.optionalKey(ProjectPayload.fields.notes),
  goalType: Schema.optionalKey(GoalType),
  goalMinutes: Schema.optionalKey(ProjectPayload.fields.goalMinutes),
  weeklyGoalMinutes: Schema.optionalKey(ProjectPayload.fields.weeklyGoalMinutes),
  color: Schema.optionalKey(LabelPayload.fields.color),
  icon: ProjectPayload.fields.icon,
}).annotate({ identifier: "ProjectUpdate" });
// Legacy time-label writes can change tracking fields without overwriting
// the project's status or notes.
export const ProjectWrite = Schema.Struct({
  ...ProjectPayload.fields,
  notes: Schema.optionalKey(ProjectPayload.fields.notes),
  status: Schema.optionalKey(Status),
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
export const TimelineProjectUpdate = Schema.Struct({
  id: Schema.String,
  payload: ProjectUpdate,
}).annotate({ identifier: "TimelineProjectUpdate" });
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
const projectSettingsFields = (values: Readonly<Record<string, string>>) => ({
  goalType: values.goalType ?? "minimum",
  goalMinutes: Number(values.goalMinutes ?? "0"),
  weeklyGoalMinutes: Number(values.weeklyGoalMinutes ?? "0"),
  color: values.color || defaultProjectColor,
  ...(values.icon === undefined ? {} : { icon: values.icon }),
});
export const decodeProjectForm = (values: Readonly<Record<string, string>>) =>
  Schema.decodeUnknownEffect(ProjectPayload)({
    ...projectSettingsFields(values),
    name: values.name?.trim(),
    status: values.status ?? "todo",
    notes: values.notes || emptyDescription,
  });
export const decodeProjectSettings = (values: Readonly<Record<string, string>>) =>
  Schema.decodeUnknownOption(ProjectSettings)(projectSettingsFields(values));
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
