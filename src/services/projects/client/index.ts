import { Effect, Layer } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { TimelineQuery } from "@/services/timeline/client";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";

const target = { api: LifePlannerApi, client: LifePlannerApiClient, group: "projects" } as const;

export class ProjectQuery extends UiHttpApi.QueryService<ProjectQuery>()("ProjectQuery", {
  ...target,
  endpoint: "listProjects",
  staleTime: "30 seconds",
}) {}

export const RetryProjects = Command.make(
  "RetryProjects",
  { args: {} },
  () => ProjectQuery.invalidate().pipe(Effect.as(Component.noop)),
);

const invalidates = () => [ProjectQuery, TimelineQuery];

export class CreateProject extends UiHttpApi.CommandService<CreateProject>()("CreateProject", {
  ...target, endpoint: "createProject", invalidates,
}) {}

export class UpdateProject extends UiHttpApi.CommandService<UpdateProject>()("UpdateProject", {
  ...target, endpoint: "updateProject", invalidates,
}) {}

export class DeleteProject extends UiHttpApi.CommandService<DeleteProject>()("DeleteProject", {
  ...target, endpoint: "deleteProject", invalidates,
}) {}

export const projectClientLayer = Layer.mergeAll(
  ProjectQuery.layer, CreateProject.layer, UpdateProject.layer, DeleteProject.layer,
);
