import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { instantIso, instantMillis, localDay, PlannerDay } from "@/lib/planner-date";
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
  optimistic: ({ payload }) => {
    const workout = {
      ...payload, id: crypto.randomUUID(), sourceName: "Manual", indoor: payload.indoor ?? false,
      endDate: instantIso(instantMillis(payload.startDate) + payload.durationMinutes * 60_000),
    };
    const date = localDay(payload.startDate);
    return [WorkoutQuery.patchAll((days, { search, sort }) => {
      if (search && ![workout.activityType, workout.status, workout.notes, workout.startDate]
        .join(" ").toLowerCase().includes(search.toLowerCase())) return days;
      return days.map((day) => day.date !== date ? day : {
        ...day, workouts: sort === "-startDate" ? [workout, ...day.workouts] : [...day.workouts, workout],
      });
    })];
  },
}) {}

export class UpdateWorkout extends UiHttpApi.CommandService<UpdateWorkout>()("UpdateWorkout", {
  ...workouts, endpoint: "updateWorkout", invalidates,
  args: {
    ...UpdateWorkoutRequest.fields,
    moveTo: Schema.optional(PlannerDay),
  },
  request: ({ id, payload }) => ({ params: { id }, payload }),
  optimistic: ({ id, payload, moveTo }) => [
    WorkoutQuery.patchAll((days) => {
      const source = days.find((day) => day.workouts.some((item) => item.id === id));
      const workout = source?.workouts.find((item) => item.id === id);
      if (!source || !workout) return days;
      const startDate = payload.startDate ?? workout.startDate;
      const durationMinutes = payload.durationMinutes ?? workout.durationMinutes;
      const date = moveTo ?? (payload.startDate ? localDay(startDate) : source.date);
      const updated = {
        ...workout, startDate, durationMinutes,
        endDate: instantIso(instantMillis(startDate) + durationMinutes * 60_000),
        activityType: payload.activityType ?? workout.activityType,
        status: payload.status ?? workout.status,
        indoor: payload.indoor ?? workout.indoor,
        distanceKilometres: payload.distanceKilometres === undefined ? workout.distanceKilometres : payload.distanceKilometres ?? undefined,
        notes: payload.notes === undefined ? workout.notes : payload.notes ?? undefined,
      };
      return days.map((day) => {
        if (day === source) return {
          ...day, workouts: day.date === date ? day.workouts.map((item) => item.id === id ? updated : item)
            : day.workouts.filter((item) => item.id !== id),
        };
        return day.date === date ? { ...day, workouts: [...day.workouts, updated] } : day;
      });
    }),
  ],
}) {}

export class DeleteWorkout extends UiHttpApi.CommandService<DeleteWorkout>()("DeleteWorkout", {
  ...workouts, endpoint: "deleteWorkout", invalidates,
  optimistic: ({ params: { id } }) => [
    WorkoutQuery.patchAll((days) => days.map((day) => ({
      ...day, workouts: day.workouts.filter((item) => item.id !== id),
    }))),
  ],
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
