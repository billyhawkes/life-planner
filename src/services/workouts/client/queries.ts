import type { PlannerRoute } from "@/router";
import { readOptions } from "@/services/workouts/helpers";
import type { WorkoutOverviewQuery, WorkoutScheduleQuery } from "@/services/workouts/schema";

export const workoutScheduleFor = (route: PlannerRoute, today: string): typeof WorkoutScheduleQuery.Type | undefined => {
  const { search, sort, week, month } = readOptions(route.search, today);
  switch (route._tag) {
    case "day": return { search, sort, day: route.search.day ?? today };
    case "week": return { search, sort, week: week ?? today };
    case "calendar": return { search, sort, month };
    default: return undefined;
  }
};

export const workoutStatsFor = (route: PlannerRoute, today: string): typeof WorkoutOverviewQuery.Type | undefined => {
  if (route._tag !== "workouts") return undefined;
  const { activity, range } = readOptions(route.search, today);
  return { activity, range };
};
