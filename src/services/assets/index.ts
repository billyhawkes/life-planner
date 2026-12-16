import { Assets, S3Credentials, S3Endpoint } from "@krak-stack/registry/assets";
import { assetWorkflowsLayer } from "@krak-stack/registry/assets/workflows";
import { defaultAssetProcessingOptions } from "@krak-stack/registry/assets/processing";
import { OutputFormat } from "@xberg-io/xberg";
import { Config, Effect, Layer, Option, String } from "effect";
import { FetchHttpClient } from "effect/http";
import { postgresLayer } from "@/db";
import { workflowEngine } from "@/services/workflow";

const s3Credentials = Config.all({
  accessKeyId: Config.Redacted("AWS_ACCESS_KEY_ID"),
  secretAccessKey: Config.Redacted("AWS_SECRET_ACCESS_KEY"),
  sessionToken: Config.option(Config.Redacted("AWS_SESSION_TOKEN")).pipe(
    Config.map(Option.getOrUndefined),
  ),
  region: Config.NonEmptyString("AWS_REGION").pipe(
    Config.orElse(() => Config.NonEmptyString("AWS_DEFAULT_REGION")),
  ),
  expiration: Config.option(Config.Date("AWS_CREDENTIAL_EXPIRATION")).pipe(
    Config.map(Option.map((date) => date.getTime())),
  ),
});

const assetsS3 = Layer.mergeAll(
  Layer.effect(
    S3Credentials,
    s3Credentials.pipe(
      Config.map(({ expiration, ...credentials }) =>
        Effect.succeed({
          ...credentials,
          ...(Option.isSome(expiration) ? { expiration: expiration.value } : {}),
        }),
      ),
    ),
  ),
  Layer.effect(
    S3Endpoint,
    Config.option(Config.String("AWS_ENDPOINT_URL")).pipe(
      Config.map((endpoint) => Effect.succeed(Option.getOrUndefined(endpoint))),
    ),
  ),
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
    Layer.provideMerge(Assets.layerWith({
      // Reprocess prior assets under a new identity: preserving columns and
      // line breaks matters for statement parsers.
      processorVersion: 5,
      extraction: { ...defaultAssetProcessingOptions.extraction, outputFormat: OutputFormat.Plain },
    }).pipe(Layer.provide(assetsS3))),
    Layer.provideMerge(workflowEngine(database)),
    Layer.provide(assetsDatabase(database)),
  );
