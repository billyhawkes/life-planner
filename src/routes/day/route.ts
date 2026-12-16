import { Schema } from "effect";
import { Route } from "effect/ui";
import { PlannerDay } from "@/lib/planner-date";
import { scheduleSearch } from "../schedule-search";

export const DayRoute = Route.make("/day", {
  search: { ...scheduleSearch, day: Schema.optionalKey(PlannerDay) },
});
