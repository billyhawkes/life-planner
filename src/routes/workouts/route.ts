import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";

export const StatsSearch = Schema.Struct({
  tab: Schema.optionalKey(Schema.Literals(["overview", "log"])),
  activity: Schema.optionalKey(Schema.NonEmptyString),
  metric: Schema.optionalKey(Schema.Literals(["pace", "distance", "duration"])),
  range: Schema.optionalKey(Schema.Literals(["all", "30", "90", "365"])),
}).annotate({ identifier: "PlannerStatsSearch" });

export const WorkoutsRoute = Route.make(navigationPaths.workouts, { search: StatsSearch.fields });
