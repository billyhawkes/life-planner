import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { instantIso, instantMillis, PlannerDay } from "@/lib/planner-date";
import { UpdateWorkoutRequest, WorkoutOverviewQuery, WorkoutScheduleQuery } from "../schema";

const workouts = { api: LifePlannerApi, client: LifePlannerApiClient, group: "workouts" } as const;

export class WorkoutQuery extends UiHttpApi.QueryService<WorkoutQuery>()("WorkoutQuery", {
  ...workouts, endpoint: "scheduleWorkouts",
  args: WorkoutScheduleQuery.fields,
  request: (query) => ({ query }),
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {}

export class WorkoutStatsQuery extends UiHttpApi.QueryService<WorkoutStatsQuery>()("WorkoutStatsQuery", {
  ...workouts, endpoint: "workoutOverview",
  args: WorkoutOverviewQuery.fields,
  request: (query) => ({ query }),
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {}

export const workoutQueries = [WorkoutQuery, WorkoutStatsQuery] as const;
const invalidates = () => workoutQueries;

export const RefreshWorkouts = Command.make("RefreshWorkouts", {}, () =>
  Effect.all(workoutQueries.map((query) => query.invalidate())).pipe(Effect.as(Component.noop)),
);

export class CreateWorkout extends UiHttpApi.CommandService<CreateWorkout>()("CreateWorkout", {
  ...workouts, endpoint: "createWorkout", invalidates,
}) {}

export class UpdateWorkout extends UiHttpApi.CommandService<UpdateWorkout>()("UpdateWorkout", {
  ...workouts, endpoint: "updateWorkout", invalidates,
  args: {
    ...UpdateWorkoutRequest.fields,
    schedule: Schema.optional(WorkoutScheduleQuery),
    moveTo: Schema.optional(PlannerDay),
  },
  request: ({ id, payload }) => ({ params: { id }, payload }),
  optimistic: ({ id, payload: { startDate, status }, schedule, moveTo }) => {
    if (!schedule) return [];
    if (moveTo && startDate) {
      return [WorkoutQuery.patch(schedule, (days) => {
        const workout = days.flatMap((day) => day.workouts).find((item) => item.id === id);
        if (!workout || !days.some((day) => day.date === moveTo)) return days;
        const endDate = instantIso(instantMillis(startDate) + workout.durationMinutes * 60_000);
        return days.map((day) => ({
          ...day,
          workouts: day.date === moveTo
            ? [...day.workouts.filter((item) => item.id !== id), { ...workout, startDate, endDate }]
            : day.workouts.filter((item) => item.id !== id),
        }));
      })];
    }
    if (status === undefined) return [];
    return [WorkoutQuery.patch(schedule, (days) => days.map((day) => ({
      ...day,
      workouts: day.workouts.map((workout) => workout.id === id ? { ...workout, status } : workout),
    })))];
  },
}) {}

export class DeleteWorkout extends UiHttpApi.CommandService<DeleteWorkout>()("DeleteWorkout", {
  ...workouts, endpoint: "deleteWorkout", invalidates,
}) {}

export const workoutClientLayer = Layer.mergeAll(
  WorkoutQuery.layer, WorkoutStatsQuery.layer, CreateWorkout.layer, UpdateWorkout.layer, DeleteWorkout.layer,
);

export const importWorkoutArchive = (api: LifePlannerApiClient["Service"]["workouts"], file: File) =>
  Effect.suspend(() => {
    const payload = new FormData();
    payload.set("archive", file);
    return api.importArchive({ payload });
  });
