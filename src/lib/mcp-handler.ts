import { type Cause, Effect, Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import type { HttpClient, HttpRouter } from "effect/http";
import { HttpApiAdapter } from "@krak-stack/registry/httpapi/adapter";
import { makeHttpApiToolkit } from "@krak-stack/registry/httpapi/toolkit";

import { LifePlannerApi } from "@/api";

const exposedOperations = new Set([
  "habits.completeHabit",
  "habits.createHabit",
  "habits.deleteHabit",
  "habits.listHabits",
  "habits.updateHabit",
  "tasks.createTask",
  "tasks.deleteTask",
  "tasks.listTasks",
  "tasks.updateTask",
  "timeline.createBlock",
  "timeline.createLabel",
  "timeline.createProject",
  "timeline.deleteBlock",
  "timeline.deleteProject",
  "timeline.listBlocks",
  "timeline.listLabels",
  "timeline.listProjects",
  "timeline.startTimer",
  "timeline.stopTimer",
  "timeline.updateProject",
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
  baseUrl: "http://planner",
  include: ({ operation }) =>
    operation.operationId !== undefined &&
    exposedOperations.has(operation.operationId),
});

export const mcpLayer: Layer.Layer<
  McpServer.McpServer,
  Layer.Error<ReturnType<typeof HttpApiAdapter.layer>> | Cause.IllegalArgumentError,
  HttpRouter.HttpRouter | HttpClient.HttpClient
> = Layer.effectDiscard(
  Effect.gen(function* () {
    const { toolkit, handlers } = yield* makeHttpApiToolkit({
      toolMetaKey: "training-ledger/httpapi",
    });
    yield* McpServer.registerToolkit(toolkit).pipe(Effect.provide(handlers));
  }),
).pipe(
  Layer.provideMerge(
    McpServer.layerHttpRequestScoped({
      name: "training-ledger",
      version: "1.0.0",
      path: "/api/mcp",
      protocols: [McpProtocol.v2026_07_28],
    }),
  ),
  Layer.provide(adapterLayer),
);
