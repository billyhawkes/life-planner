import { Effect } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { decodeWorkoutForm } from "../schema";

export const workoutWrites = {
  save: (
    api: PlannerApi["workouts"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeWorkoutForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateWorkout({ params: { id }, payload })
          : api.createWorkout({ payload }),
      ),
    ),
  remove: (api: PlannerApi["workouts"], id: string) =>
    api.deleteWorkout({ params: { id } }),
  importArchive: (api: PlannerApi["workouts"], file: File) =>
    Effect.suspend(() => {
      const payload = new FormData();
      payload.set("archive", file);
      return api.importArchive({ payload });
    }),
};
