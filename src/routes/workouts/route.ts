import { Schema } from "effect";
import { Route } from "effect/ui";

export const StatsSearch = Schema.Struct({
  activity: Schema.optionalKey(Schema.Literals(["running", "cycling"])),
  metric: Schema.optionalKey(Schema.Literals(["pace", "distance"])),
  range: Schema.optionalKey(Schema.Literals(["all", "30", "90", "365"])),
}).annotate({ identifier: "PlannerStatsSearch" });

export const WorkoutsRoute = Route.make("/workouts", { search: StatsSearch.fields });
