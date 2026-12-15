import { Effect } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { decodeWorkoutForm, type WorkoutUpdate } from "../schema";

export const workoutWrites = {
  save: (
    api: PlannerApi["workouts"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeWorkoutForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateWorkout({
              params: { id },
              payload: {
                ...payload,
                distanceKilometres: payload.distanceKilometres ?? null,
                notes: payload.notes ?? null,
              },
            })
          : api.createWorkout({ payload }),
      ),
    ),
  remove: (api: PlannerApi["workouts"], id: string) =>
    api.deleteWorkout({ params: { id } }),
  update: (api: PlannerApi["workouts"], id: string, payload: WorkoutUpdate) =>
    api.updateWorkout({ params: { id }, payload }),
  importArchive: (api: PlannerApi["workouts"], file: File) =>
    Effect.suspend(() => {
      const payload = new FormData();
      payload.set("archive", file);
      return api.importArchive({ payload });
    }),
};
