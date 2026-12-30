import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import {
  Habit,
  HabitCompletion,
  HabitIdParams,
  HabitOccurrence,
  HabitPayload,
  HabitScheduleQuery,
} from "./schema";

export const HabitsApiGroup = HttpApiGroup.make("habits")
  .annotate(OpenApi.Title, "Habits")
  .annotate(
    OpenApi.Description,
    "Manage daily routines and record completions.",
  )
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
    })
      .annotate(
        OpenApi.Description,
        "Removes the selected routine along with its daily records.",
      )
      .annotate(OpenApi.Summary, "Delete a habit and its completion history"),
  )
  .add(
    HttpApiEndpoint.get("listHabits", "/api/habits", {
      success: Schema.Array(Habit),
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Returns the habits available for daily tracking.",
      )
      .annotate(OpenApi.Summary, "List daily habits"),
  )
  .add(
    HttpApiEndpoint.post("createHabit", "/api/habits", {
      payload: HabitPayload,
      success: Habit,
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Adds a routine and returns the saved habit.",
      )
      .annotate(OpenApi.Summary, "Create a daily habit"),
  )
  .add(
    HttpApiEndpoint.patch("updateHabit", "/api/habits/:id", {
      params: HabitIdParams,
      payload: HabitPayload,
      success: Habit,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Replaces the selected habit's settings and returns the result.",
      )
      .annotate(OpenApi.Summary, "Update a daily habit"),
  )
  .add(
    HttpApiEndpoint.put("completeHabit", "/api/habits/:id/completion", {
      params: HabitIdParams,
      payload: HabitCompletion,
      success: HabitCompletion,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Records whether the selected habit was completed on the supplied date.",
      )
      .annotate(OpenApi.Summary, "Set a habit's completion for a day"),
  );
