import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";

export const DashboardRoute = Route.make(navigationPaths.dashboard, {
  search: { search: Schema.optionalKey(Schema.String) },
});
