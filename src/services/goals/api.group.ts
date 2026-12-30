import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Goal, GoalId, GoalPayload } from "./schema";

export const GoalsApiGroup = HttpApiGroup.make("goals")
  .annotate(OpenApi.Title, "Goals")
  .annotate(OpenApi.Description, "Manage planner goals.")
  .add(
    HttpApiEndpoint.post("createGoal", "/api/goals", {
      payload: GoalPayload,
      success: Goal,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.patch("updateGoal", "/api/goals/:id", {
      params: GoalId,
      payload: GoalPayload,
      success: Goal,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.delete("deleteGoal", "/api/goals/:id", {
      params: GoalId,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Exclude, true),
  );
