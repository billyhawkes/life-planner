import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Task, TaskIdParams, TaskPayload, TaskUpdate } from "./schema";

export const TasksApiGroup = HttpApiGroup.make("tasks")
  .annotate(OpenApi.Title, "Tasks")
  .annotate(
    OpenApi.Description,
    "Manage the inbox, scheduled work and completed tasks.",
  )
  .add(
    HttpApiEndpoint.get("listTasks", "/api/tasks", {
      success: Schema.Array(Task),
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Returns scheduled tasks together with tasks that have no date.",
      )
      .annotate(OpenApi.Summary, "List tasks, including the undated inbox"),
  )
  .add(
    HttpApiEndpoint.post("createTask", "/api/tasks", {
      payload: TaskPayload,
      success: Task,
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Saves the supplied task and returns it with its assigned ID.",
      )
      .annotate(OpenApi.Summary, "Create a task"),
  )
  .add(
    HttpApiEndpoint.patch("updateTask", "/api/tasks/:id", {
      params: TaskIdParams,
      payload: TaskUpdate,
      success: Task,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Changes the supplied fields and returns the updated task.",
      )
      .annotate(OpenApi.Summary, "Edit, schedule, complete or reopen a task"),
  )
  .add(
    HttpApiEndpoint.delete("deleteTask", "/api/tasks/:id", {
      params: TaskIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Removes the task by ID and returns no content.",
      )
      .annotate(OpenApi.Summary, "Delete a task"),
  );
