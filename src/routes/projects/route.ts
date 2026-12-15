import { Schema } from "effect";
import { Route } from "effect/ui";

export const ProjectRoute = Route.make("/projects/:id", {
  params: { id: Schema.NonEmptyString },
});
