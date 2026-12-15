import { Schema } from "effect";
import { HabitOccurrence } from "@/services/habits/schema";
import { Task } from "@/services/tasks/schema";
import { Project, TimeBlock } from "@/services/timeline/schema";
import { Workout } from "@/services/workouts/schema";

export const PlannerView = Schema.Literals([
  "dashboard",
  "project",
  "today",
  "week",
  "calendar",
  "stats",
  "menu",
]).annotate({ identifier: "PlannerView" });

export const PlannerFilters = Schema.Struct({
  view: PlannerView,
  day: Schema.String,
  week: Schema.String,
  month: Schema.String,
  search: Schema.String,
  activity: Schema.String,
  range: Schema.String,
  sort: Schema.String,
  projectId: Schema.optionalKey(Schema.NonEmptyString),
}).annotate({ identifier: "PlannerFilters" });

export const PlannerSnapshot = Schema.Struct({
  days: Schema.Array(
    Schema.Struct({
      date: Schema.String,
      workouts: Schema.Array(Workout),
      tasks: Schema.Array(Task),
      habits: Schema.Array(HabitOccurrence),
    }),
  ),
  tasks: Schema.Array(Task),
  projects: Schema.Array(Project),
  blocks: Schema.Array(TimeBlock),
  overview: Schema.NullOr(
    Schema.Struct({
      completedCount: Schema.Number,
      distanceKilometres: Schema.Number,
      currentPace: Schema.NullOr(Schema.Number),
      trends: Schema.Array(Workout),
      activityTypes: Schema.Array(Schema.String),
      recentWorkouts: Schema.Array(Workout),
    }),
  ),
}).annotate({ identifier: "PlannerSnapshot" });

export type PlannerSnapshot = typeof PlannerSnapshot.Type;
export type PlannerFilters = typeof PlannerFilters.Type;
