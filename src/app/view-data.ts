import type { PlannerRoute } from "@/router";
import type { HabitOccurrence } from "@/services/habits/schema";
import type { Task } from "@/services/tasks/schema";
import { adjacentDay } from "@/services/timeline/helpers";
import type { TimelineData, TimelineQueryArgs } from "@/services/timeline/schema";
import { readOptions, weekStart } from "@/services/workouts/helpers";
import type { ScheduledWorkoutDay, WorkoutOverviewQuery, WorkoutScheduleQuery, WorkoutStats } from "@/services/workouts/schema";

export type PlannerData = typeof TimelineData.Type & {
  readonly overview: typeof WorkoutStats.Type | null;
  readonly tasks: readonly Task[];
  readonly days: readonly (typeof ScheduledWorkoutDay.Type & {
    readonly tasks: readonly Task[];
    readonly habits: readonly HabitOccurrence[];
  })[];
};

export const timelineScope = (route: PlannerRoute): typeof TimelineQueryArgs.Type.scope =>
  route._tag === "workouts" || route._tag === "budgets" || route._tag === "budgetImport" || route._tag === "project" || route._tag === "projects" || route._tag === "calendar" || route._tag === "assets" || route._tag === "notes" || route._tag === "note" || route._tag === "task" || route._tag === "tasks"
    ? "running"
    : "all";

export const workoutScheduleFor = (route: PlannerRoute, today: string): typeof WorkoutScheduleQuery.Type | undefined => {
  const { search, sort, week, month } = readOptions(route.search, today);
  switch (route._tag) {
    case "day": return { search, sort, day: route.search.day ?? today };
    case "week": return { search, sort, week: week ?? today };
    case "calendar": return { search, sort, month };
    default: return undefined;
  }
};

export const habitScheduleFor = (route: PlannerRoute, today: string) => {
  const schedule = workoutScheduleFor(route, today);
  if (schedule?.day) return { after: schedule.day, before: adjacentDay(schedule.day, 1) };
  if (schedule?.week) return { after: schedule.week, before: adjacentDay(schedule.week, 7) };
  if (schedule?.month) {
    const start = weekStart(`${schedule.month}-01`, today);
    return { after: start, before: adjacentDay(start, 42) };
  }
  return undefined;
};

export const workoutStatsFor = (route: PlannerRoute, today: string): typeof WorkoutOverviewQuery.Type | undefined => {
  if (route._tag !== "workouts") return undefined;
  const { activity, range } = readOptions(route.search, today);
  return { activity, range };
};
