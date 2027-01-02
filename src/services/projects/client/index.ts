import { Effect, Layer } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { TimelineQuery } from "@/services/timeline/client";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { defaultProjectIcon, type Project } from "../schema";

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
  optimistic: ({ payload }) => {
    const project = { ...payload, id: crypto.randomUUID(), archived: false, icon: payload.icon ?? defaultProjectIcon };
    return [
      ProjectQuery.patch({}, (projects) => [...projects, project]),
      TimelineQuery.patchAll((data) => ({ ...data, projects: [...data.projects, project] })),
    ];
  },
}) {}

export class UpdateProject extends UiHttpApi.CommandService<UpdateProject>()("UpdateProject", {
  ...target, endpoint: "updateProject", invalidates,
  optimistic: ({ params: { id }, payload }) => {
    const update = (project: Project) => project.id === id ? { ...project, ...payload } : project;
    return [
      ProjectQuery.patch({}, (projects) => projects.map(update)),
      TimelineQuery.patchAll((data) => ({ ...data, projects: data.projects.map(update) })),
    ];
  },
}) {}

export class DeleteProject extends UiHttpApi.CommandService<DeleteProject>()("DeleteProject", {
  ...target, endpoint: "deleteProject", invalidates,
  optimistic: ({ params: { id } }) => {
    const archive = (project: Project) => project.id === id ? { ...project, archived: true } : project;
    return [
      ProjectQuery.patch({}, (projects) => projects.map(archive)),
      TimelineQuery.patchAll((data) => ({ ...data, projects: data.projects.map(archive) })),
    ];
  },
}) {}

export const projectClientLayer = Layer.mergeAll(
  ProjectQuery.layer, CreateProject.layer, UpdateProject.layer, DeleteProject.layer,
);
