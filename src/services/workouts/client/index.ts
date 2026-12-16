import { Effect, Schema } from "effect";
import { Command, Component, Query, UiSchema } from "effect/ui";
import { PlannerHttp, type PlannerApi } from "@/lib/api-client";
import {
  decodeWorkoutForm, ScheduledWorkoutDay, UpdateWorkoutRequest, WorkoutIdParams,
  WorkoutOverviewQuery, WorkoutScheduleQuery, WorkoutStats, type WorkoutUpdate,
} from "../schema";

export const workoutWrites = {
  save: (
    api: PlannerApi["workouts"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeWorkoutForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateWorkout({
              params: { id },
              payload: {
                ...payload,
                distanceKilometres: payload.distanceKilometres ?? null,
                notes: payload.notes ?? null,
              },
            })
          : api.createWorkout({ payload }),
      ),
    ),
  remove: (api: PlannerApi["workouts"], id: string) =>
    api.deleteWorkout({ params: { id } }),
  update: (api: PlannerApi["workouts"], id: string, payload: WorkoutUpdate) =>
    api.updateWorkout({ params: { id }, payload }),
  importArchive: (api: PlannerApi["workouts"], file: File) =>
    Effect.suspend(() => {
      const payload = new FormData();
      payload.set("archive", file);
      return api.importArchive({ payload });
    }),
};

export class WorkoutQuery extends Query.Service<WorkoutQuery>()("WorkoutQuery", {
  args: WorkoutScheduleQuery.fields,
  success: Schema.Array(ScheduledWorkoutDay),
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ workouts }) => (query) =>
      workouts.scheduleWorkouts({ query }).pipe(Effect.mapError(() => "Could not load scheduled workouts.")),
    ),
  );
}

export class WorkoutStatsQuery extends Query.Service<WorkoutStatsQuery>()("WorkoutStatsQuery", {
  args: WorkoutOverviewQuery.fields,
  success: WorkoutStats,
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ workouts }) => (query) =>
      workouts.workoutOverview({ query }).pipe(Effect.mapError(() => "Could not load workout stats.")),
    ),
  );
}

export const workoutQueries = [WorkoutQuery, WorkoutStatsQuery] as const;

export const RefreshWorkouts = Command.make("RefreshWorkouts", {}, () =>
  Effect.all(workoutQueries.map((query) => query.invalidate())).pipe(Effect.as(Component.noop)),
);

export const WorkoutWrite = UiSchema.TaggedEnum({
  Save: { id: Schema.NullOr(Schema.String), fields: Schema.Record(Schema.String, Schema.String) },
  Delete: WorkoutIdParams.fields,
  UpdateWorkout: UpdateWorkoutRequest.fields,
});

export class MutateWorkout extends Command.Service<MutateWorkout>()("MutateWorkout", {
  args: { action: WorkoutWrite, schedule: Schema.optional(WorkoutScheduleQuery) },
  success: Schema.String,
  error: Schema.String,
  invalidates: () => workoutQueries,
  optimistic: ({ action, schedule }) => {
    if (action._tag !== "UpdateWorkout" || !schedule || action.payload.status === undefined) return [];
    const { status } = action.payload;
    return [WorkoutQuery.patch(schedule, (days) => days.map((day) => ({
      ...day,
      workouts: day.workouts.map((workout) =>
        workout.id === action.id ? { ...workout, status } : workout,
      ),
    })))];
  },
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ workouts }) => ({ action }) =>
      WorkoutWrite.match(action, {
        Save: ({ id, fields }) => workoutWrites.save(workouts, id, fields).pipe(Effect.asVoid),
        Delete: ({ id }) => workoutWrites.remove(workouts, id),
        UpdateWorkout: ({ id, payload }) => workoutWrites.update(workouts, id, payload).pipe(Effect.asVoid),
      }).pipe(
        Effect.as(""),
        Effect.mapError((error) => error._tag === "SchemaError"
          ? "Check the entered values and try again."
          : "The change could not be saved. Please try again."),
      ),
    ),
  );
}
