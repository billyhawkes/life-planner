import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";
import { PlannerDay } from "@/lib/planner-date";
import { scheduleSearch } from "../schedule-search";

export const DayRoute = Route.make(navigationPaths.day, {
  search: { ...scheduleSearch, day: Schema.optionalKey(PlannerDay) },
});
