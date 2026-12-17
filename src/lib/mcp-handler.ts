import { Effect, Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { FetchHttpClient } from "effect/http";
import { HttpApiAdapter } from "@krak-stack/registry/httpapi/adapter";
import { makeHttpApiToolkit } from "@krak-stack/registry/httpapi/toolkit";

import { LifePlannerApi } from "@/api";

const exposedOperations = new Set([
  "habits.completeHabit",
  "habits.createHabit",
  "habits.deleteHabit",
  "habits.listHabits",
  "habits.updateHabit",
  "tasks.completeTask",
  "tasks.createTask",
  "tasks.deleteTask",
  "tasks.listTasks",
  "tasks.updateTask",
  "timeline.createBlock",
  "timeline.createLabel",
  "timeline.deleteBlock",
  "timeline.listBlocks",
  "timeline.listLabels",
  "timeline.startTimer",
  "timeline.stopTimer",
  "timeline.updateTimeBlock",
  "timeline.updateTimeLabel",
  "workouts.createWorkout",
  "workouts.deleteWorkout",
  "workouts.importWorkouts",
  "workouts.listWorkouts",
  "workouts.summarizeWorkouts",
  "workouts.updateWorkout",
]);

const adapterLayer = HttpApiAdapter.layer({
  api: LifePlannerApi,
  baseUrl:
    process.env.SITE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
  include: ({ operation }) =>
    operation.operationId !== undefined &&
    exposedOperations.has(operation.operationId),
}).pipe(Layer.provide(FetchHttpClient.layer));

export const mcpLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { toolkit, handlers } = yield* makeHttpApiToolkit({
      toolMetaKey: "training-ledger/httpapi",
    });
    yield* McpServer.registerToolkit(toolkit).pipe(Effect.provide(handlers));
  }),
).pipe(
  Layer.provideMerge(
    McpServer.layerHttp({
      name: "training-ledger",
      version: "1.0.0",
      path: "/api/mcp",
      protocols: [McpProtocol.v2025_11_25],
    }),
  ),
  Layer.provide(adapterLayer),
);
