import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import {
  HealthImportPayload,
  Workout,
  WorkoutIdParams,
  WorkoutImportResult,
  WorkoutIndex,
  WorkoutListQuery,
  WorkoutPayload,
  ScheduledWorkoutDay,
  WorkoutOverviewQuery,
  WorkoutScheduleQuery,
  WorkoutStats,
  WorkoutUpdate,
  WorkoutSummary,
  WorkoutSummaryQuery,
} from "./schema";

export const WorkoutsApiGroup = HttpApiGroup.make("workouts")
  .annotate(OpenApi.Title, "Workouts")
  .annotate(
    OpenApi.Description,
    "Plan sessions and track workouts imported from Apple Health.",
  )
  .add(
    HttpApiEndpoint.get("scheduleWorkouts", "/api/workouts/schedule", {
      query: WorkoutScheduleQuery,
      success: Schema.Array(ScheduledWorkoutDay),
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.get("workoutOverview", "/api/workouts/overview", {
      query: WorkoutOverviewQuery,
      success: WorkoutStats,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.post("importArchive", "/api/workouts/archive", {
      payload: HealthImportPayload.pipe(
        HttpApiSchema.asMultipartStream({ maxFileSize: 2 * 1024 ** 3 }),
      ),
      success: WorkoutImportResult,
      error: [HttpApiError.BadRequest, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.post("importWorkouts", "/api/workouts/import", {
      payload: WorkoutIndex,
      success: WorkoutImportResult,
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Summary,
        "Import parsed workout records, updating matching IDs and replacing matching planned sessions",
      )
      .annotate(
        OpenApi.Description,
        "Accepts an array of parsed workout records, not an archive path. For Apple Health ZIP files use the browser upload form.",
      ),
  )
  .add(
    HttpApiEndpoint.delete("deleteWorkout", "/api/workouts/:id", {
      params: WorkoutIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Removes the selected session from the workout history or schedule.",
      )
      .annotate(OpenApi.Summary, "Delete a workout"),
  )
  .add(
    HttpApiEndpoint.get("listWorkouts", "/api/workouts", {
      query: WorkoutListQuery,
      success: Schema.Array(Workout),
      error: HttpApiError.InternalServerError,
    })
      .annotate(OpenApi.Summary, "List Apple Health workouts")
      .annotate(
        OpenApi.Description,
        "Returns recent workouts from the local Apple Health export index, with optional activity and date filters.",
      ),
  )
  .add(
    HttpApiEndpoint.post("createWorkout", "/api/workouts", {
      payload: WorkoutPayload,
      success: Workout,
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Saves the session details and returns the new workout.",
      )
      .annotate(OpenApi.Summary, "Create a workout or planned session"),
  )
  .add(
    HttpApiEndpoint.patch("updateWorkout", "/api/workouts/:id", {
      params: WorkoutIdParams,
      payload: WorkoutUpdate,
      success: Workout,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Changes the supplied session fields and returns the updated workout.",
      )
      .annotate(OpenApi.Summary, "Update a workout or planned session"),
  )
  .add(
    HttpApiEndpoint.get("summarizeWorkouts", "/api/workouts/summary", {
      query: WorkoutSummaryQuery,
      success: WorkoutSummary,
      error: HttpApiError.InternalServerError,
    })
      .annotate(OpenApi.Summary, "Summarize Apple Health workouts")
      .annotate(
        OpenApi.Description,
        "Aggregates workout count, duration, distance, active energy, and activity types over a requested number of days.",
      ),
  );
// Browser endpoints share this group but are omitted from JSON API/MCP docs.;
