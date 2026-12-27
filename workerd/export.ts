import * as Cluster from "@alchemy.run/effect-cluster";
import { Effect, Schema } from "effect";
import { Entity } from "effect/cluster";
import { Rpc } from "effect/rpc";
import { NotePayload } from "../src/services/notes/schema";
import { entities } from "./pool.ts";

const exportsByNote = Entity.make("NoteExport", [
  Rpc.make("Markdown", { payload: NotePayload, success: Schema.String }),
]);

export default class NoteExport extends Cluster.Entity<NoteExport>()(
  exportsByNote,
  { main: import.meta.url, maxIdleTime: "15 seconds" },
  Effect.succeed(Effect.succeed(exportsByNote.of({
    Markdown: ({ payload }) => Effect.succeed(`# ${payload.name}\n\n${payload.description}\n`),
  }))).pipe(Effect.provide(entities)),
) {}
