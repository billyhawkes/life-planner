import { Schema } from "effect";
import { Route } from "effect/ui";
import { PlannerDay } from "@/lib/planner-date";
import { scheduleSearch } from "../schedule-search";

export const WeekRoute = Route.make("/week", {
  search: { ...scheduleSearch, week: Schema.optionalKey(PlannerDay) },
});
