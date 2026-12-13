import { Schema } from "effect";
import { Route } from "effect/ui";
import { HabitDate } from "@/services/habits/schema";
import { scheduleSearch } from "../schedule-search";

export const WeekRoute = Route.make("/week", {
  search: { ...scheduleSearch, week: Schema.optionalKey(HabitDate) },
});
