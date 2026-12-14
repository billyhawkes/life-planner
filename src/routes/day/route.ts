import { Schema } from "effect";
import { Route } from "effect/ui";
import { HabitDate } from "@/services/habits/schema";
import { scheduleSearch } from "../schedule-search";

export const DayRoute = Route.make("/day", {
  search: { ...scheduleSearch, day: Schema.optionalKey(HabitDate) },
});
