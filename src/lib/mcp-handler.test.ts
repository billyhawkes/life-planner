import { describe, it, expect } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { McpClient, McpProtocol, McpServer } from "effect/ai";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";

import { mcpLayer } from "./mcp-handler";

describe("application MCP access", () => {
  it.live(
    "discovers and calls tools across independent workers without a session",
    () =>
      Effect.gen(function* () {
        const worker = () =>
          HttpRouter.toWebHandler(
            mcpLayer.pipe(
              Layer.provide(FetchHttpClient.layer),
              Layer.provide(
                Layer.succeed(
                  FetchHttpClient.Fetch,
                  Object.assign(async () => Response.json([]), {
                    preconnect() {},
                  }),
                ),
              ),
              Layer.provideMerge(HttpServer.layerServices),
            ),
            { disableLogger: true },
          );
        const makeWorker = Effect.acquireRelease(Effect.sync(worker), (web) =>
          Effect.promise(() => web.dispose()),
        );
        const workers = [yield* makeWorker, yield* makeWorker];
        let requests = 0;
        const route = async (input: RequestInfo | URL, init?: RequestInit) => {
          const response = await workers[requests++ % 2]!.handler(
            new Request(input, init),
          );
          expect(response.headers.has("mcp-session-id")).toBe(false);
          return response;
        };
        const client = McpClient.layerHttp({
          name: "planner-test",
          version: "1",
          url: "http://localhost/api/mcp",
          protocol: McpProtocol.v2026_07_28,
        }).pipe(
          Layer.provide(FetchHttpClient.layer),
          Layer.provide(
            Layer.succeed(
              FetchHttpClient.Fetch,
              Object.assign(route, { preconnect() {} }),
            ),
          ),
        );
        yield* Effect.gen(function* () {
          const mcp = yield* McpClient.McpClient;
          const tool = (yield* mcp.listTools()).find(
            (t) => t.name === "tasks_listTasks",
          );
          if (!tool) throw new Error("Missing tasks_listTasks");
          const result = yield* mcp.callTool({ tool, arguments: {} });
          expect(result.isError).toBeFalsy();
          expect(requests).toBeGreaterThanOrEqual(3);
        }).pipe(Effect.provide(client));
      }),
  );

  it.live(
    "exposes only the allowed operations and labels their write capabilities",
    () =>
      Effect.gen(function* () {
        const tools = yield* Effect.gen(function* () {
          const server = yield* McpServer.McpServer;
          return server.tools.map(({ tool }) => tool);
        }).pipe(
          Effect.provide(
            mcpLayer.pipe(
              Layer.provide(
                Layer.merge(HttpRouter.layer, FetchHttpClient.layer),
              ),
            ),
          ),
        );
        expect(tools.map((tool) => tool.name).sort()).toEqual([
          "habits_completeHabit",
          "habits_createHabit",
          "habits_deleteHabit",
          "habits_listHabits",
          "habits_updateHabit",
          "tasks_createTask",
          "tasks_deleteTask",
          "tasks_listTasks",
          "tasks_updateTask",
          "timeline_createBlock",
          "timeline_createLabel",
          "timeline_createProject",
          "timeline_deleteBlock",
          "timeline_deleteProject",
          "timeline_listBlocks",
          "timeline_listLabels",
          "timeline_listProjects",
          "timeline_startTimer",
          "timeline_stopTimer",
          "timeline_updateProject",
          "timeline_updateTimeBlock",
          "timeline_updateTimeLabel",
          "workouts_createWorkout",
          "workouts_deleteWorkout",
          "workouts_importWorkouts",
          "workouts_listWorkouts",
          "workouts_summarizeWorkouts",
          "workouts_updateWorkout",
        ]);
        expect(
          tools
            .filter((tool) => tool.annotations?.readOnlyHint === false)
            .map((tool) => tool.name)
            .sort(),
        ).toEqual([
          "habits_completeHabit",
          "habits_createHabit",
          "habits_deleteHabit",
          "habits_updateHabit",
          "tasks_createTask",
          "tasks_deleteTask",
          "tasks_updateTask",
          "timeline_createBlock",
          "timeline_createLabel",
          "timeline_createProject",
          "timeline_deleteBlock",
          "timeline_deleteProject",
          "timeline_startTimer",
          "timeline_stopTimer",
          "timeline_updateProject",
          "timeline_updateTimeBlock",
          "timeline_updateTimeLabel",
          "workouts_createWorkout",
          "workouts_deleteWorkout",
          "workouts_importWorkouts",
          "workouts_updateWorkout",
        ]);
      }),
  );
});
