import { BunServices } from "@effect/platform-bun";
import { Effect, FileSystem } from "effect";
import { HtmlServer } from "effect/ui/html";
import { plannerDocument } from "@/http";

// Bun-only build adapter: the Worker has no access to the build directory.
await Effect.runPromise(Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const template = yield* fs.readFileString("dist/client/index.html");
  yield* fs.writeFileString("tmp/workerd-tools/page.html", HtmlServer.document(template, plannerDocument()));
}).pipe(Effect.provide(BunServices.layer)));
