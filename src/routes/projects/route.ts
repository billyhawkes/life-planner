import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";

export const ProjectsRoute = Route.make(navigationPaths.projects);
export const ProjectRoute = Route.make(navigationPaths.project, {
  params: { id: Schema.NonEmptyString },
});
