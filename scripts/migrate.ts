import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { DatabaseLive } from "@/db";

Effect.log("Database migrations complete").pipe(
  Effect.provide(DatabaseLive),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
);
