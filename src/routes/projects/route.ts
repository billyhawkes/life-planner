import { Schema } from "effect";
import { Route } from "effect/ui";

export const ProjectsRoute = Route.make("/projects");
export const ProjectRoute = Route.make("/projects/:id", {
  params: { id: Schema.NonEmptyString },
});
