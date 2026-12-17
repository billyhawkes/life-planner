import { Effect } from "effect";
import type { LifePlannerApiClient } from "@/api-client";
import { decodeGoalForm } from "../schema";

export const goalWrites = {
  save: (
    api: LifePlannerApiClient["Service"]["goals"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeGoalForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateGoal({ params: { id }, payload })
          : api.createGoal({ payload }),
      ),
    ),
  remove: (api: LifePlannerApiClient["Service"]["goals"], id: string) =>
    api.deleteGoal({ params: { id } }),
};
