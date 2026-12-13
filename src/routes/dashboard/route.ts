import { Schema } from "effect";
import { Route } from "effect/ui";

export const DashboardRoute = Route.make("/", {
  search: { search: Schema.optionalKey(Schema.String) },
});
