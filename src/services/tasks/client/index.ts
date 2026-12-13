import { Effect } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { decodeTaskForm } from "../schema";

export const taskWrites = {
  save: (
    api: PlannerApi["tasks"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeTaskForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateTask({ params: { id }, payload })
          : api.createTask({ payload }),
      ),
    ),
  remove: (api: PlannerApi["tasks"], id: string) =>
    api.deleteTask({ params: { id } }),
  complete: (api: PlannerApi["tasks"], id: string, completed: boolean) =>
    api.completeTask({ params: { id }, payload: { completed } }),
};
