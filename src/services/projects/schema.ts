import { Schema } from "effect";
import { Description, emptyDescription } from "@/lib/description";
import { LucideIconName } from "@/lib/lucide-icon";
import { Status } from "@/lib/status";

export const GoalType = Schema.Literals(["minimum", "maximum"]).annotate({
  identifier: "TimeGoalType",
});
export const defaultProjectColor = "#327b68";
export const defaultProjectIcon = "folder-open";
const ProjectSettings = Schema.Struct({
  goalType: GoalType,
  goalMinutes: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 1440 }),
  ),
  weeklyGoalMinutes: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 10080 }),
  ),
  color: Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/)),
  icon: Schema.optionalKey(LucideIconName),
}).annotate({ identifier: "ProjectSettings" });
export const ProjectPayload = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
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
  color: Schema.optionalKey(ProjectPayload.fields.color),
  icon: ProjectPayload.fields.icon,
}).annotate({ identifier: "ProjectUpdate" });
// Legacy time-label writes can change tracking fields without overwriting
// the project's status or notes.
export const ProjectWrite = Schema.Struct({
  ...ProjectPayload.fields,
  notes: Schema.optionalKey(ProjectPayload.fields.notes),
  status: Schema.optionalKey(Status),
}).annotate({ identifier: "ProjectWrite" });

export const ProjectId = Schema.Struct({ id: Schema.String }).annotate({ identifier: "ProjectId" });
export const ProjectPatch = Schema.Struct({
  ...ProjectId.fields,
  payload: ProjectUpdate,
}).annotate({ identifier: "ProjectPatch" });
export class ProjectError extends Schema.TaggedError<ProjectError, { readonly brand: unique symbol }>()("ProjectError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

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
