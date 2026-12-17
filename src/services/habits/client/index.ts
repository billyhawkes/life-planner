import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { HabitCompletion, HabitIdParams, HabitScheduleQuery } from "../schema";

const habits = { api: LifePlannerApi, client: LifePlannerApiClient, group: "habits" } as const;

export class HabitQuery extends UiHttpApi.QueryService<HabitQuery>()("HabitQuery", {
  ...habits, endpoint: "scheduleHabits",
  args: HabitScheduleQuery.fields,
  request: (query) => ({ query }),
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {}

export const RetryHabits = Command.make("RetryHabits", { args: HabitScheduleQuery.fields },
  (args) => HabitQuery.invalidate(args).pipe(Effect.as(Component.noop)),
);

const invalidates = () => [HabitQuery];

export class CreateHabit extends UiHttpApi.CommandService<CreateHabit>()("CreateHabit", {
  ...habits, endpoint: "createHabit", invalidates,
}) {}

export class UpdateHabit extends UiHttpApi.CommandService<UpdateHabit>()("UpdateHabit", {
  ...habits, endpoint: "updateHabit", invalidates,
}) {}

export class DeleteHabit extends UiHttpApi.CommandService<DeleteHabit>()("DeleteHabit", {
  ...habits, endpoint: "deleteHabit", invalidates,
}) {}

export class CompleteHabit extends UiHttpApi.CommandService<CompleteHabit>()("CompleteHabit", {
  ...habits, endpoint: "completeHabit", invalidates,
  args: { ...HabitIdParams.fields, ...HabitCompletion.fields, schedule: Schema.optional(HabitScheduleQuery) },
  request: ({ id, date, completed }) => ({ params: { id }, payload: { date, completed } }),
  optimistic: ({ id, date, completed, schedule }) => schedule
    ? [HabitQuery.patch(schedule, (rows) => rows.map((row) =>
        row.date === date && row.habit.id === id ? { ...row, completed } : row,
      ))]
    : [],
}) {}

export const habitClientLayer = Layer.mergeAll(
  HabitQuery.layer, CreateHabit.layer, UpdateHabit.layer, DeleteHabit.layer, CompleteHabit.layer,
);
