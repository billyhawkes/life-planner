import { HttpApiAdapter, Mcp } from "@krak-stack/registry/httpapi-adapters";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { LifePlannerApi } from "@/api";

export const mcpLayer = Mcp.fromHttpApi({
  toolMetaKey: "training-ledger/httpapi",
}).pipe(
  Layer.provide(HttpApiAdapter.layer({ api: LifePlannerApi, baseUrl: "http://planner" })),
  Layer.provideMerge(
    McpServer.layerHttpRequestScoped({
      name: "training-ledger",
      version: "1.0.0",
      path: "/api/mcp",
      protocols: [McpProtocol.v2026_07_28],
    }),
  ),
);
