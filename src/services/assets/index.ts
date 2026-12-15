import * as Credentials from "@distilled.cloud/aws/Credentials";
import * as Endpoint from "@distilled.cloud/aws/Endpoint";
import { Assets } from "@krak-stack/assets";
import { assetWorkflowsLayer } from "@krak-stack/assets/workflows";
import { Layer, String } from "effect";
import { FetchHttpClient } from "effect/http";
import { postgresLayer } from "@/db";
import { workflowEngine } from "@/services/workflow";

const assetsS3 = Layer.mergeAll(
  Credentials.fromEnv(),
  Endpoint.fromEnv(),
  FetchHttpClient.layer,
);

export const assetsDatabase = (variable: "DATABASE_URL" | "TEST_DATABASE_URL") =>
  postgresLayer(variable, {
    transformQueryNames: String.camelToSnake,
    transformResultNames: String.snakeToCamel,
    transformJson: false,
  });

export const assetsRuntime = (database: "DATABASE_URL" | "TEST_DATABASE_URL") =>
  assetWorkflowsLayer.pipe(
    // Keep staged finalization: Assets verifies size and checksum before publishing.
    Layer.provideMerge(Assets.layer.pipe(Layer.provide(assetsS3))),
    Layer.provideMerge(workflowEngine(database)),
    Layer.provide(assetsDatabase(database)),
  );
