import { Schema } from "effect";
import { instantMillis, PlannerDay } from "@/lib/planner-date";

export const DEFAULT_HABIT_ICON = "circle-check";

export const HabitIcon = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  Schema.isMaxLength(100),
).annotate({ identifier: "HabitIcon" });

export const HabitPayload = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(100)),
  icon: HabitIcon,
  startDate: PlannerDay,
  notes: Schema.String.check(Schema.isMaxLength(2000)),
}).annotate({ identifier: "HabitPayload" });

export const Habit = Schema.Struct({
  id: Schema.String,
  ...HabitPayload.fields,
}).annotate({ identifier: "Habit" });

export const HabitOccurrence = Schema.Struct({
  habit: Habit,
  date: PlannerDay,
  completed: Schema.Boolean,
}).annotate({ identifier: "HabitOccurrence" });

export const HabitScheduleQuery = Schema.Struct({
  after: PlannerDay,
  before: PlannerDay,
}).check(
  Schema.makeFilter(({ after, before }) => {
    const days = (instantMillis(before) - instantMillis(after)) / 86_400_000;
    return days > 0 && days <= 42;
  }, { message: "Choose a range of one to 42 days." }),
).annotate({ identifier: "HabitScheduleQuery" });

export const HabitIdParams = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "HabitIdParams",
});
export const HabitCompletion = Schema.Struct({
  date: PlannerDay,
  completed: Schema.Boolean,
}).annotate({ identifier: "HabitCompletion" });
export const decodeHabitForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(HabitPayload)({
    name: values.name?.trim(),
    icon: values.icon ?? DEFAULT_HABIT_ICON,
    startDate: values.startDate,
    notes: values.notes?.trim() ?? "",
  });

export const decodeCompletionForm = (values: Record<string, string>) =>
  Schema.decodeUnknownEffect(HabitCompletion)({
    date: values.date,
    completed:
      values.completed === "true"
        ? true
        : values.completed === "false"
          ? false
          : undefined,
  });

export class HabitDataError extends Schema.TaggedError<HabitDataError>()(
  "HabitDataError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

export type Habit = typeof Habit.Type;
export type HabitPayload = typeof HabitPayload.Type;
export type HabitOccurrence = typeof HabitOccurrence.Type;
