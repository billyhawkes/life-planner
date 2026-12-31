import { DateTime } from "effect";
import type { Editor } from "@/lib/editor";
import { inLocalZone } from "@/lib/planner-date";
import type { Workout } from "../schema";

export const workoutEditor = (workout: Workout): Editor => {
  const total = Math.round(workout.durationMinutes * 60);
  return {
    kind: "workout",
    id: workout.id,
    fields: {
      activityType: workout.activityType,
      status: workout.status,
      startDate: DateTime.formatIsoOffset(inLocalZone(workout.startDate)).slice(0, 16),
      minutes: String(Math.floor(total / 60)),
      seconds: String(total % 60),
      indoor: String(workout.indoor),
      distance: workout.distanceKilometres?.toString() ?? "",
      notes: workout.notes ?? "",
    },
  };
};
