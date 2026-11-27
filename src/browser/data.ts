import { Command, Query, UiSchema } from "@effect/ui";
import { Context, Effect, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { AppApi } from "@/api";
import { PlannerFilters, PlannerSnapshot } from "@/services/planner/schema";
import { decodeGoalForm } from "@/services/goals/schema";
import { decodeHabitForm } from "@/services/habits/schema";
import { decodeTaskForm } from "@/services/tasks/schema";
import { decodeBlockForm, decodeLabelForm } from "@/services/timeline/schema";
import { decodeWorkoutForm } from "@/services/workouts/schema";

const makeClient = HttpApiClient.make(AppApi);
class PlannerHttp extends Context.Service<
  PlannerHttp,
  Effect.Success<typeof makeClient>
>()("PlannerHttp") {}
export const plannerHttp = Layer.effect(PlannerHttp, makeClient).pipe(
  Layer.provide(FetchHttpClient.layer),
);
const tag = Query.Tag("PlannerData");

export class LoadPlanner extends Query.Service<LoadPlanner>()("LoadPlanner", {
  args: PlannerFilters.fields,
  success: PlannerSnapshot,
  error: Schema.String,
  tags: [tag],
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(
      PlannerHttp,
      (http) => (query) =>
        http.planner
          .snapshot({ query })
          .pipe(Effect.mapError(() => "Could not load the planner.")),
    ),
  );
}

export const Kind = Schema.Literals([
  "task",
  "habit",
  "goal",
  "workout",
  "label",
  "block",
]);
export const Fields = Schema.Record(Schema.String, Schema.String);
export const Editor = Schema.Struct({
  kind: Kind,
  id: Schema.NullOr(Schema.String),
  fields: Fields,
}).annotate({ identifier: "PlannerEditor" });
export type Editor = typeof Editor.Type;
export const Action = UiSchema.TaggedEnum({
  Save: { editor: Editor },
  Delete: { kind: Kind, id: Schema.String },
  CompleteTask: { id: Schema.String, completed: Schema.Boolean },
  CompleteHabit: {
    id: Schema.String,
    date: Schema.String,
    completed: Schema.Boolean,
  },
  Stop: { id: Schema.String },
  Import: { file: Schema.instanceOf(File) },
});
export type Action = typeof Action.Type;

const save = (
  http: Effect.Success<typeof makeClient>,
  { kind, id, fields }: Editor,
) =>
  Effect.gen(function* () {
    const params = { id: id ?? "" };
    switch (kind) {
      case "task": {
        const payload = yield* decodeTaskForm(fields);
        if (id) yield* http.tasks.updateTask({ params, payload });
        else yield* http.tasks.createTask({ payload });
        break;
      }
      case "habit": {
        const payload = yield* decodeHabitForm(fields);
        if (id) yield* http.habits.updateHabit({ params, payload });
        else yield* http.habits.createHabit({ payload });
        break;
      }
      case "goal": {
        const payload = yield* decodeGoalForm(fields);
        if (id) yield* http.goals.updateGoal({ params, payload });
        else yield* http.goals.createGoal({ payload });
        break;
      }
      case "workout": {
        const payload = yield* decodeWorkoutForm(fields);
        if (id) yield* http.workouts.updateWorkout({ params, payload });
        else yield* http.workouts.createWorkout({ payload });
        break;
      }
      case "label": {
        const payload = yield* decodeLabelForm(fields);
        if (id) yield* http.timeline.updateTimeLabel({ params, payload });
        else yield* http.timeline.createLabel({ payload });
        break;
      }
      case "block": {
        const utc = (value = "") => {
          const timestamp = new Date(value);
          return Number.isFinite(timestamp.getTime())
            ? timestamp.toISOString()
            : value;
        };
        const payload = yield* decodeBlockForm({
          ...fields,
          startTime: utc(fields.startTime),
          endTime: utc(fields.endTime),
        });
        if (id) yield* http.timeline.updateTimeBlock({ params, payload });
        else yield* http.timeline.createBlock({ payload });
        break;
      }
    }
  });

export const Outcome = UiSchema.TaggedEnum({
  Saved: { notice: Schema.String },
  Failed: { message: Schema.String },
});
export class MutatePlanner extends Command.Service<MutatePlanner>()(
  "MutatePlanner",
  {
    args: { action: Action },
    success: Outcome,
    invalidates: () => [tag],
  },
) {
  static readonly live = this.toLayer(
    Effect.map(
      PlannerHttp,
      (http) =>
        ({ action }) =>
          Effect.gen(function* () {
            switch (action._tag) {
              case "Save":
                yield* save(http, action.editor);
                break;
              case "Delete": {
                const params = { id: action.id };
                switch (action.kind) {
                  case "task":
                    yield* http.tasks.deleteTask({ params });
                    break;
                  case "habit":
                    yield* http.habits.deleteHabit({ params });
                    break;
                  case "goal":
                    yield* http.goals.deleteGoal({ params });
                    break;
                  case "workout":
                    yield* http.workouts.deleteWorkout({ params });
                    break;
                  case "block":
                    yield* http.timeline.deleteBlock({ params });
                    break;
                  case "label":
                    break;
                }
                break;
              }
              case "CompleteTask":
                yield* http.tasks.completeTask({
                  params: { id: action.id },
                  payload: { completed: action.completed },
                });
                break;
              case "CompleteHabit":
                yield* http.habits.completeHabit({
                  params: { id: action.id },
                  payload: { date: action.date, completed: action.completed },
                });
                break;
              case "Stop":
                yield* http.timeline.stopTimer({ params: { id: action.id } });
                break;
              case "Import": {
                const payload = new FormData();
                payload.set("archive", action.file);
                const result = yield* http.workouts.importArchive({ payload });
                return Outcome.Saved({
                  notice: `Imported ${result.imported} workouts; replaced ${result.plansReplaced} plans.`,
                });
              }
            }
            return Outcome.Saved({ notice: "" });
          }).pipe(
            Effect.catch((error) =>
              Effect.succeed(
                Outcome.Failed({
                  message:
                    error._tag === "TimelineError"
                      ? error.message
                      : error._tag === "SchemaError"
                        ? "Check the entered values and try again."
                        : action._tag === "Import" &&
                            error._tag === "BadRequest"
                          ? "Choose a valid Apple Health ZIP archive."
                          : "The change could not be saved. Please try again.",
                }),
              ),
            ),
          ),
    ),
  );
}
