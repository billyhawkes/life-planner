import type { Html } from "effect/ui/html";
import { workoutActivityIcon } from "@/services/workouts/client/components/workout-icon";
import { workoutActivity } from "@/services/workouts/activities";
import { Action, recordKey } from "@/lib/editor";
import { workoutEditor } from "@/services/workouts/client/editor";
import { recordItem, type Options } from "@/components/records";
import type { Workout } from "@/services/workouts/schema";

export const workoutList = <Msg>(
  h: Html.H<Msg>,
  items: readonly Workout[],
  options: Options<Msg>,
  compact: boolean,
) =>
  h.ul.class(!compact && "divide-y").children(
    items.map((workout) => {
      const { label } = workoutActivity(workout.activityType);
      const Icon = workoutActivityIcon(workout.activityType);
      return h.li.key(workout.id).children(recordItem(h, options, {
        variant: "workout",
        name: label,
        checked: workout.status === "completed",
        editor: workoutEditor(workout),
        size: compact ? "small" : "large",
        drag: compact ? { kind: "workout", id: workout.id } : undefined,
         completionKey: recordKey("workout", workout.id),
        onCompletion: (checked) => Action.UpdateWorkout({
          id: workout.id, payload: { status: checked ? "completed" : "planned" },
        }),
        icon: Icon(h, { size: 16 }),
      }));
    }),
  );
