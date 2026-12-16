import { Effect, Schema } from "effect";
import { Command, Component, Query, UiSchema } from "effect/ui";
import { PlannerHttp, type PlannerApi } from "@/lib/api-client";
import { decodeHabitForm, HabitCompletion, HabitIdParams, HabitOccurrence, HabitScheduleQuery } from "../schema";

const habitWrites = {
  save: (
    api: PlannerApi["habits"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeHabitForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateHabit({ params: { id }, payload })
          : api.createHabit({ payload }),
      ),
    ),
  remove: (api: PlannerApi["habits"], id: string) =>
    api.deleteHabit({ params: { id } }),
  complete: (
    api: PlannerApi["habits"],
    id: string,
    date: string,
    completed: boolean,
  ) => api.completeHabit({ params: { id }, payload: { date, completed } }),
};

export class HabitQuery extends Query.Service<HabitQuery>()("HabitQuery", {
  args: HabitScheduleQuery.fields,
  success: Schema.Array(HabitOccurrence),
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ habits }) => (query) =>
      habits.scheduleHabits({ query }).pipe(Effect.mapError(() => "Could not load habits.")),
    ),
  );
}

export const RetryHabits = Command.make("RetryHabits", { args: HabitScheduleQuery.fields },
  (args) => HabitQuery.invalidate(args).pipe(Effect.as(Component.noop)),
);

export const HabitWrite = UiSchema.TaggedEnum({
  Save: { id: Schema.NullOr(Schema.String), fields: Schema.Record(Schema.String, Schema.String) },
  Delete: HabitIdParams.fields,
  CompleteHabit: { ...HabitIdParams.fields, ...HabitCompletion.fields },
});

export class MutateHabit extends Command.Service<MutateHabit>()("MutateHabit", {
  args: { action: HabitWrite, schedule: Schema.optional(HabitScheduleQuery) },
  success: Schema.String,
  error: Schema.String,
  invalidates: () => [HabitQuery],
  optimistic: ({ action, schedule }) =>
    action._tag === "CompleteHabit" && schedule
      ? [HabitQuery.patch(schedule, (rows) => rows.map((row) =>
          row.date === action.date && row.habit.id === action.id
            ? { ...row, completed: action.completed }
            : row,
        ))]
      : [],
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ habits }) => ({ action }) =>
      HabitWrite.match(action, {
        Save: ({ id, fields }) => habitWrites.save(habits, id, fields).pipe(Effect.asVoid),
        Delete: ({ id }) => habitWrites.remove(habits, id),
        CompleteHabit: ({ id, date, completed }) => habitWrites.complete(habits, id, date, completed).pipe(Effect.asVoid),
      }).pipe(
        Effect.as(""),
        Effect.mapError((error) => error._tag === "SchemaError"
          ? "Check the entered values and try again."
          : "The change could not be saved. Please try again."),
      ),
    ),
  );
}
