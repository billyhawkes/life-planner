import { describe, it, expect } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { McpClient, McpProtocol, McpServer } from "effect/ai";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { OpenApi } from "effect/http-api";
import { LifePlannerApi } from "@/api";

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
    "matches the public OpenAPI operations and their read-only flags",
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
        const paths = OpenApi.fromApi(LifePlannerApi).paths;
        const expected = Object.values(paths).flatMap((path) =>
          Object.entries(path).map(([method, operation]) => [
            operation.operationId.replaceAll(".", "_"),
            method === "get",
          ]),
        );
        expect(tools).toHaveLength(expected.length);
        expect(Object.fromEntries(tools.map((tool) => [
          tool.name, tool.annotations?.readOnlyHint,
        ]))).toEqual(Object.fromEntries(expected));
      }),
  );
});
