import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Task, TaskCompletion, TaskIdParams, TaskPayload, TaskUpdate } from "./schema";

export const TasksApiGroup = HttpApiGroup.make("tasks")
  .add(
    HttpApiEndpoint.get("listTasks", "/api/tasks", {
      success: Schema.Array(Task),
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "List tasks, including the undated inbox"),
  )
  .add(
    HttpApiEndpoint.post("createTask", "/api/tasks", {
      payload: TaskPayload,
      success: Task,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "Create a task"),
  )
  .add(
    HttpApiEndpoint.patch("updateTask", "/api/tasks/:id", {
      params: TaskIdParams,
      payload: TaskUpdate,
      success: Task,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Edit, schedule, complete or reopen a task"),
  )
  .add(
    HttpApiEndpoint.put("completeTask", "/api/tasks/:id/completion", {
      params: TaskIdParams,
      payload: TaskCompletion,
      success: Task,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Complete or reopen a task"),
  )
  .add(
    HttpApiEndpoint.delete("deleteTask", "/api/tasks/:id", {
      params: TaskIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Delete a task"),
  );
