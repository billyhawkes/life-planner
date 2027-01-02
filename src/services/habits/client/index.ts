import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { adjacentDay } from "@/services/timeline/helpers";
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
  optimistic: ({ payload }) => {
    const habit = { ...payload, id: crypto.randomUUID() };
    return [HabitQuery.patchAll((rows, { after, before }) => {
      const next = [...rows];
      for (let date = after; date < before; date = adjacentDay(date, 1)) {
        if (date >= habit.startDate) next.push({ habit, date, completed: false });
      }
      return next.sort((a, b) => a.date.localeCompare(b.date));
    })];
  },
}) {}

export class UpdateHabit extends UiHttpApi.CommandService<UpdateHabit>()("UpdateHabit", {
  ...habits, endpoint: "updateHabit", invalidates,
  optimistic: ({ params: { id }, payload }) => [
    HabitQuery.patchAll((rows, { after, before }) => {
      const habit = { ...payload, id };
      const next = rows.filter((row) => row.habit.id !== id || row.date >= habit.startDate)
        .map((row) => row.habit.id === id ? { ...row, habit } : row);
      for (let date = after; date < before; date = adjacentDay(date, 1)) {
        if (date >= habit.startDate && !rows.some((row) => row.date === date && row.habit.id === id))
          next.push({ habit, date, completed: false });
      }
      return next.sort((a, b) => a.date.localeCompare(b.date));
    }),
  ],
}) {}

export class DeleteHabit extends UiHttpApi.CommandService<DeleteHabit>()("DeleteHabit", {
  ...habits, endpoint: "deleteHabit", invalidates,
  optimistic: ({ params: { id } }) => [
    HabitQuery.patchAll((rows) => rows.filter((row) => row.habit.id !== id)),
  ],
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
