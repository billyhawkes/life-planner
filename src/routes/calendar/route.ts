import { Schema } from "effect";
import { Route } from "effect/ui";
import { PlannerMonth } from "@/lib/planner-date";
import { scheduleSearch } from "../schedule-search";

export const CalendarRoute = Route.make("/calendar", {
  search: { ...scheduleSearch, month: Schema.optionalKey(PlannerMonth) },
});
