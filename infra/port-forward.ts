import { Stage } from "alchemy";
import { Data, Effect, Layer, Option, RcMap, Stream } from "effect";
import { FetchHttpClient } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as Preview from "./cluster";
import * as Homelab from "./homelab";
import * as Production from "./production";

class PoolError extends Data.TaggedError("PoolError")<{ message: string }> {}

export const portForward = Layer.effect(FetchHttpClient.Fetch, Effect.gen(function* () {
  const { name, host, flags } = (yield* Stage) === "local"
    ? { name: Preview.name, host: Preview.host, flags: ["--kubeconfig", Preview.kubeconfig] }
    : { name: Production.namespace, host: Production.host, flags: ["--context", Homelab.context, "-n", Production.namespace] };
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const kubectl = (...args: string[]) => ChildProcess.make("kubectl", [...flags, ...args], { stderr: "inherit" });
  // Wait only when D1 needs a tunnel, so kubectl doesn't select an old pod.
  const deployment = `deployment/${name}`;
  const rollout = yield* Effect.cached(
    spawner.exitCode(kubectl("rollout", "status", deployment, "--timeout=120s")).pipe(
      Effect.filterOrFail((code) => code === 0, () => new PoolError({ message: `${deployment} rollout failed` })),
      Effect.timeout("125 seconds"),
      Effect.tapError(Effect.logError),
    ),
  );
  const forward = Effect.fn("portForward")(function* (port: string) {
    yield* rollout;
    const tunnel = yield* spawner.spawn(kubectl("port-forward", "--address=127.0.0.1", deployment, `:${port}`));
    const line = yield* tunnel.stdout.pipe(
      Stream.decodeText(), Stream.splitLines, Stream.runHead, Effect.timeout("30 seconds"),
    );
    const address = Option.getOrUndefined(line)?.match(/Forwarding from (127\.0\.0\.1:\d+)/)?.[1];
    if (!address) return yield* new PoolError({ message: `Cannot forward ${deployment}:${port}` });
    return address;
  });

  // Keep the admin tunnel across D1's two-second retries, including in watch mode.
  const forwards = yield* RcMap.make({ lookup: forward, idleTimeToLive: "5 seconds" });

  const request = yield* FetchHttpClient.Fetch;
  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  return Object.assign((input: RequestInfo | URL, init?: RequestInit) => {
    if (!(input instanceof URL) || input.hostname !== host) return request(input, init);
    return run(Effect.scoped(Effect.gen(function* () {
      const url = new URL(input);
      url.host = yield* RcMap.get(forwards, url.port);
      return yield* Effect.tryPromise(() => request(url, init)).pipe(
        Effect.tapError(() => RcMap.invalidate(forwards, input.port)),
      );
    })), { signal: init?.signal ?? undefined });
  }, { preconnect: request.preconnect });
}));
