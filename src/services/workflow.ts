import { BunClusterHttp } from "@effect/platform-bun";
import { Config, Effect, Layer, Option } from "effect";
import {
  ClusterWorkflowEngine,
  RunnerAddress,
  SingleRunner,
} from "effect/cluster";
import { Digest } from "effect/crypto";
import { postgresLayer } from "@/db";

const runners = Layer.unwrap(
  Config.option(Config.NonEmptyString("WORKFLOW_RUNNER_HOST")).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.succeed(
            SingleRunner.layer().pipe(Layer.provide(Digest.layerWebCrypto)),
          ),
        onSome: (host) =>
          Config.Port("WORKFLOW_RUNNER_PORT").pipe(
            Effect.map((port) =>
              BunClusterHttp.layer({
                transport: "http",
                storage: "sql",
                shardingConfig: {
                  runnerAddress: Option.some(RunnerAddress.make(host, port)),
                },
              }),
            ),
          ),
      }),
    ),
  ),
);

export const workflowEngine = (database: "DATABASE_URL" | "TEST_DATABASE_URL") =>
  ClusterWorkflowEngine.layer.pipe(
    Layer.provide(runners),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide(postgresLayer(database)),
  );
