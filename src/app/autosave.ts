import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { NoteUpdate } from "@/services/notes/schema";
import { noTaskType, TaskUpdate } from "@/services/tasks/schema";
import { ProjectUpdate } from "@/services/timeline/schema";

export const AutosaveDraft = Schema.Struct({
  kind: Schema.Literals(["task", "note", "project"]),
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
    return yield* Effect.never;
  })).pipe(Effect.as(Component.noop)),
);

export const decodeNoteChanges = (fields: AutosaveDraft["fields"]) =>
  Schema.decodeUnknownOption(NoteUpdate)({
    name: fields.name?.trim(),
    description: fields.description,
  });

export const isProjectDetail = (field: string) => field === "name" || field === "notes" || field === "status";

export const decodeProjectChanges = ({ name, notes, status }: AutosaveDraft["fields"]) =>
  Schema.decodeUnknownOption(ProjectUpdate)({
    ...(name === undefined ? {} : { name: name.trim() }),
    ...(notes === undefined ? {} : { notes }),
    ...(status === undefined ? {} : { status }),
  });

export const decodeTaskChanges = ({ title, notes, date, projectId, status, type }: AutosaveDraft["fields"]) =>
  Schema.decodeUnknownOption(TaskUpdate)({
    ...(title === undefined ? {} : { title: title.trim() }),
    ...(notes === undefined ? {} : { notes }),
    ...(date === undefined ? {} : { date: date || null }),
    ...(projectId === undefined ? {} : { projectId: !projectId || projectId === "no-project" ? null : projectId }),
    ...(status === undefined ? {} : { status }),
    ...(type === undefined ? {} : { type: type === noTaskType ? null : type }),
  });

