import * as Workerd from "@alchemy.run/workerd";
import * as D1Client from "@effect/sql-d1/D1Client";
import { WorkerEnvironment } from "alchemy/Workers/WorkerEnvironment";
import { Effect, Layer, Schema } from "effect";
import { HttpServerResponse as Response } from "effect/http";
import { makeHandler } from "../experiments/workerd/worker";
import { NotePayload } from "../src/services/notes/schema";
import NoteExport from "./export.ts";
import { nodes } from "./pool.ts";

const database = Workerd.D1.Database("Notes", {
  migrations: "../experiments/workerd/kind/migrations",
});
const bucket = Workerd.R2.Bucket("NoteExports");

export default class Api extends Workerd.Worker<Api>()(
  "PlannerApi",
  {
    main: import.meta.url,
    build: { input: { tsconfig: new URL("../tsconfig.json", import.meta.url).pathname } },
    port: 30691,
    assets: { directory: "../dist/client", htmlHandling: "none", runWorkerFirst: ["/"] },
  },
  Effect.gen(function* () {
    const db = yield* Workerd.D1.QueryDatabase(yield* database);
    const files = yield* Workerd.R2.ReadWriteBucket(yield* bucket);
    const exports = yield* NoteExport;
    const env = yield* WorkerEnvironment;
    let web: ReturnType<typeof makeHandler> | undefined;
    return {
      fetch: Effect.gen(function* () {
        const request = yield* Workerd.Request;
        const path = new URL(request.url).pathname;
        if (path === "/") return Response.redirect("/notes");
        const match = /^\/api\/notes\/([a-f0-9]{32})(\/export)?$/.exec(path);
        const id = match?.[1];
        if (id && match?.[2]) {
          const row = yield* db.prepare("SELECT name, description FROM notes WHERE id = ?").bind(id).first();
          if (!row) return Response.empty({ status: 404 });
          const key = `notes/${id}.md`;
          if (request.method === "POST") {
            const note = yield* Schema.decodeUnknownEffect(NotePayload)(row);
            const exporter = yield* exports.getByName(id);
            yield* files.put(key, yield* exporter.Markdown(note));
            return Response.empty({ status: 204 });
          }
          if (request.method !== "GET") return Response.empty({ status: 405 });
          const file = yield* files.get(key);
          return file ? Response.text(yield* file.text()) : Response.empty({ status: 404 });
        }
        const { handler } = web ??= makeHandler(env.PAGE, D1Client.layer({ db: yield* db.raw }));
        const response = yield* Effect.promise(() => handler(request));
        if (id && request.method === "DELETE" && response.ok) {
          yield* files.delete(`notes/${id}.md`);
        }
        return Response.fromWeb(response);
      }).pipe(Effect.orDie),
    };
  }).pipe(Effect.provide(Layer.mergeAll(
    nodes, Workerd.D1.QueryDatabaseBinding, Workerd.R2.ReadWriteBucketBinding,
  ))),
) {}
