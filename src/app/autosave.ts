import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { NoteUpdate } from "@/services/notes/schema";
import { TaskUpdate } from "@/services/tasks/schema";

export const AutosaveDraft = Schema.Struct({
  kind: Schema.Literals(["task", "note"]),
  id: Schema.String,
  fields: Schema.Record(Schema.String, Schema.String),
  revision: Schema.Number,
  status: Schema.Literals(["waiting", "saving", "failed", "invalid"]),
  waitingError: Schema.optional(Schema.Literals(["failed", "invalid"])),
});
export type AutosaveDraft = typeof AutosaveDraft.Type;

export const WarnBeforeLeaving = Mount.make(
  "WarnBeforeLeaving",
  { args: {} },
  (node: HTMLElement) => Effect.scoped(Effect.gen(function* () {
    const window = node.ownerDocument.defaultView;
    if (!window) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("beforeunload", warn)),
      () => Effect.sync(() => window.removeEventListener("beforeunload", warn)),
    );
    yield* Effect.never;
  })).pipe(Effect.as(Component.noop)),
);

export const decodeNoteChanges = (fields: AutosaveDraft["fields"]) =>
  Schema.decodeUnknownOption(NoteUpdate)({
    name: fields.name?.trim(),
    description: fields.description,
  });

export const decodeTaskChanges = (fields: AutosaveDraft["fields"]) =>
  Schema.decodeUnknownOption(TaskUpdate)({
    title: fields.title?.trim(),
    notes: fields.notes,
    date: fields.date === undefined ? undefined : fields.date || null,
    projectId: fields.projectId === undefined ? undefined
      : !fields.projectId || fields.projectId === "no-project" ? null
      : fields.projectId,
    completed: fields.completed === "true" ? true : fields.completed === "false" ? false : fields.completed,
  });

