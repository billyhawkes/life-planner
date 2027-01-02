import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Projects } from "./index";
import { ProjectError } from "./schema";

const projectApiError = (error: ProjectError) =>
  error.cause === undefined ? error : new HttpApiError.InternalServerError({});

export const projectsHandler = HttpApiBuilder.group(
  LifePlannerApi,
  "projects",
  (handlers) =>
    handlers
      .handle("listProjects", () =>
        Effect.flatMap(Projects, (service) => service.list).pipe(
          Effect.mapError(() => new HttpApiError.InternalServerError({})),
        ),
      )
      .handle("createProject", ({ payload }) =>
        Effect.flatMap(Projects, (service) =>
          service.create(payload).pipe(Effect.mapError(projectApiError)),
        ),
      )
      .handle("updateProject", ({ params, payload }) =>
        Effect.flatMap(Projects, (service) =>
          service.update({ ...params, payload }).pipe(Effect.mapError(projectApiError)),
        ),
      )
      .handle("deleteProject", ({ params }) =>
        Effect.flatMap(Projects, (service) =>
          service.archive(params).pipe(Effect.mapError(projectApiError)),
        ),
      ),
);
