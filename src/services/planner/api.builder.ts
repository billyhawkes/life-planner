import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { AppApi } from "@/api";
import { selectedDay } from "@/services/timeline/helpers";
import { dateKey, readOptions } from "@/services/workouts/helpers";
import { loadDashboard } from "./dashboard";
import type { PlannerSnapshot } from "./schema";

export const plannerHandler = HttpApiBuilder.group(
  AppApi,
  "planner",
  (handlers) =>
    handlers.handle("snapshot", ({ query }) =>
      Effect.gen(function* () {
        const data = yield* loadDashboard(
          readOptions({
            ...query,
          }),
          selectedDay(query.day),
        );
        return {
          days:
            "days" in data
              ? data.days.map((day) => ({ ...day, date: dateKey(day.date) }))
              : [],
          tasks: data.view === "dashboard" ? data.tasks : [],
          goals: data.view === "dashboard" ? data.goals : [],
          labels: data.timeline?.labels ?? [],
          blocks: data.timeline?.blocks ?? [],
          overview:
            data.view === "stats"
              ? {
                  ...data.overview,
                  currentPace: data.overview.currentPace ?? null,
                }
              : null,
        } satisfies PlannerSnapshot;
      }).pipe(Effect.mapError(() => new HttpApiError.InternalServerError({}))),
    ),
);
