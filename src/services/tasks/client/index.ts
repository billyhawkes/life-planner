import { Effect } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { decodeTaskForm, type TaskUpdate } from "../schema";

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
  update: (api: PlannerApi["tasks"], id: string, payload: typeof TaskUpdate.Type) =>
    api.updateTask({ params: { id }, payload }),
};
