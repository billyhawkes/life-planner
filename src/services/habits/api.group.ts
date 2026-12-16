import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Habit, HabitCompletion, HabitIdParams, HabitOccurrence, HabitPayload, HabitScheduleQuery } from "./schema";

export const HabitsApiGroup = HttpApiGroup.make("habits")
  .add(
    HttpApiEndpoint.get("scheduleHabits", "/api/habits/schedule", {
      query: HabitScheduleQuery,
      success: Schema.Array(HabitOccurrence),
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.delete("deleteHabit", "/api/habits/:id", {
      params: HabitIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Delete a habit and its completion history"),
  )
  .add(
    HttpApiEndpoint.get("listHabits", "/api/habits", {
      success: Schema.Array(Habit),
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "List daily habits"),
  )
  .add(
    HttpApiEndpoint.post("createHabit", "/api/habits", {
      payload: HabitPayload,
      success: Habit,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "Create a daily habit"),
  )
  .add(
    HttpApiEndpoint.patch("updateHabit", "/api/habits/:id", {
      params: HabitIdParams,
      payload: HabitPayload,
      success: Habit,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Update a daily habit"),
  )
  .add(
    HttpApiEndpoint.put("completeHabit", "/api/habits/:id/completion", {
      params: HabitIdParams,
      payload: HabitCompletion,
      success: HabitCompletion,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Set a habit's completion for a day"),
  );
