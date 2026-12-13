import { Schema } from "effect";
import { Route } from "effect/ui";
import { scheduleSearch } from "../schedule-search";

const Month = Schema.String.check(Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/));

export const CalendarRoute = Route.make("/calendar", {
  search: { ...scheduleSearch, month: Schema.optionalKey(Month) },
});
