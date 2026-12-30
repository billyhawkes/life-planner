import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";
import { PlannerMonth } from "@/lib/planner-date";
import { scheduleSearch } from "../schedule-search";

export const CalendarRoute = Route.make(navigationPaths.calendar, {
  search: { ...scheduleSearch, month: Schema.optionalKey(PlannerMonth) },
});
