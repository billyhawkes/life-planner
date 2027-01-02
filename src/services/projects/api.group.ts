import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Project, ProjectError, ProjectId, ProjectPayload, ProjectUpdate } from "./schema";

const mutationErrors = [
  ProjectError.pipe(HttpApiSchema.status(400)),
  HttpApiError.InternalServerError,
];

export const ProjectsApiGroup = HttpApiGroup.make("projects")
  .annotate(OpenApi.Title, "Projects")
  .annotate(OpenApi.Description, "Manage projects, their status, notes and time targets.")
  .add(
    HttpApiEndpoint.get("listProjects", "/api/projects", {
      success: Schema.Array(Project),
      error: HttpApiError.InternalServerError,
    })
      .annotate(OpenApi.Summary, "List projects")
      .annotate(
        OpenApi.Description,
        "Returns all projects with IDs, status, notes and time targets. Filter out entries with archived set to true to see current projects.",
      ),
  )
  .add(
    HttpApiEndpoint.post("createProject", "/api/projects", {
      payload: ProjectPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(OpenApi.Summary, "Create a project")
      .annotate(
        OpenApi.Description,
        "Creates a project with a status, notes and daily and weekly targets in minutes. List projects after creation to find its ID.",
      ),
  )
  .add(
    HttpApiEndpoint.patch("updateProject", "/api/projects/:id", {
      params: ProjectId,
      payload: ProjectUpdate,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(OpenApi.Summary, "Update a project")
      .annotate(
        OpenApi.Description,
        "Changes only the supplied fields of the project identified by its ID.",
      ),
  )
  .add(
    HttpApiEndpoint.delete("deleteProject", "/api/projects/:id", {
      params: ProjectId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(OpenApi.Summary, "Archive a project")
      .annotate(
        OpenApi.Description,
        "Archives the project and preserves its recorded time blocks. Archived projects remain in the project list.",
      ),
  );
