import { Effect } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { decodeHabitForm } from "../schema";

export const habitWrites = {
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
