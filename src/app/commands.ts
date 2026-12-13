import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { goalWrites } from "@/services/goals/client";
import { habitWrites } from "@/services/habits/client";
import { taskWrites } from "@/services/tasks/client";
import { timelineWrites } from "@/services/timeline/client";
import { workoutWrites } from "@/services/workouts/client";
import { PlannerHttp, type PlannerApi } from "@/lib/api-client";
import { PlannerFilters } from "@/planner-snapshot";
import { LoadPlanner } from "./queries";
import { Action, PlannerMutationError, type Editor } from "./editor-state";

const save = (http: PlannerApi, { kind, id, fields }: Editor) => {
  switch (kind) {
    case "task":
      return taskWrites.save(http.tasks, id, fields);
    case "habit":
      return habitWrites.save(http.habits, id, fields);
    case "goal":
      return goalWrites.save(http.goals, id, fields);
    case "workout":
      return workoutWrites.save(http.workouts, id, fields);
    case "label":
      return timelineWrites.saveLabel(http.timeline, id, fields);
    case "block":
      return timelineWrites.saveBlock(http.timeline, id, fields);
  }
};

export class MutatePlanner extends Command.Service<MutatePlanner>()(
  "MutatePlanner",
  {
    args: { action: Action, filters: Schema.optional(PlannerFilters) },
    success: Schema.String,
    error: PlannerMutationError,
    optimistic: ({ action, filters }) =>
      action._tag === "AdjustBlock" && filters
        ? [
            LoadPlanner.patch(filters, (snapshot) => ({
              ...snapshot,
              blocks: snapshot.blocks.map((block) =>
                block.id === action.id
                  ? { ...block, ...action.payload }
                  : block,
              ),
            })),
          ]
        : [],
    invalidates: ({ action }) =>
      action._tag === "AdjustBlock" ? [LoadPlanner] : [],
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
              case "AdjustBlock":
                yield* http.timeline.updateTimeBlock({
                  params: { id: action.id },
                  payload: action.payload,
                });
                break;
              case "Delete": {
                const { id } = action;
                switch (action.kind) {
                  case "task":
                    yield* taskWrites.remove(http.tasks, id);
                    break;
                  case "habit":
                    yield* habitWrites.remove(http.habits, id);
                    break;
                  case "goal":
                    yield* goalWrites.remove(http.goals, id);
                    break;
                  case "workout":
                    yield* workoutWrites.remove(http.workouts, id);
                    break;
                  case "block":
                    yield* timelineWrites.removeBlock(http.timeline, id);
                    break;
                  case "label":
                    yield* http.timeline.deleteTimeLabel({ params: { id } });
                    break;
                }
                break;
              }
              case "CompleteTask":
                yield* taskWrites.complete(
                  http.tasks,
                  action.id,
                  action.completed,
                );
                break;
              case "CompleteHabit":
                yield* habitWrites.complete(
                  http.habits,
                  action.id,
                  action.date,
                  action.completed,
                );
                break;
              case "Start":
                yield* timelineWrites.start(http.timeline, {
                  labelId: action.labelId,
                  confirmMaximum: action.confirmMaximum,
                });
                break;
              case "Stop":
                yield* timelineWrites.stop(http.timeline, action.id);
                break;
              case "CancelTimer":
                yield* timelineWrites.cancel(http.timeline, action.id);
                break;
              case "Import": {
                const result = yield* workoutWrites.importArchive(
                  http.workouts,
                  action.file,
                );
                return `Imported ${result.imported} workouts; replaced ${result.plansReplaced} plans.`;
              }
            }
            return "";
          }).pipe(
            Effect.mapError(
              (error) =>
                new PlannerMutationError({
                  maximumReached:
                    error._tag === "TimelineError" &&
                    error.maximumReached === true,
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
            Effect.tap(() =>
              action._tag === "AdjustBlock"
                ? Effect.void
                : LoadPlanner.invalidate(),
            ),
          ),
    ),
  );
}
