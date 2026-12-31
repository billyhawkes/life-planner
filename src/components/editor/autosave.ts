import { ProjectSettings } from "@/services/timeline/client/project-settings";
import { Command, Component, Mount } from "effect/ui";
import { Clock, Effect, Option, Schema } from "effect";
import { UpdateProject } from "@/services/timeline/client";
import { UpdateTask } from "@/services/tasks/client";
import { UpdateNote } from "@/services/notes/client";
import { recordKey } from "@/lib/editor";
import { decodeNoteChanges } from "@/services/notes/client/changes";
import { decodeTaskChanges } from "@/services/tasks/client/editor";
import { decodeProjectChanges, isProjectDetail } from "@/services/timeline/client/project-editor";
import { AutosaveDraft, Message, timedAutosaveResult, type PlannerUpdates } from "@/planner-model";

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

export const waitForAutosave = Command.make(
  "WaitForAutosave",
  { args: { key: Schema.String, revision: Schema.Finite } },
  (args) =>
    Effect.gen(function* () {
      yield* Effect.sleep("500 millis");
      const startedAt = yield* Clock.currentTimeMillis;
      return Message.AutosaveDue({ ...args, startedAt });
    }),
);

const finishAutosave = Command.make("FinishAutosave", { args: timedAutosaveResult }, ({ startedAt, ...result }) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const elapsed = Math.max(0, now - startedAt);
    if (elapsed < 200) yield* Effect.sleep(200 - elapsed);
    return Message.AutosaveSettled(result);
  }),
);

export const displayedAutosaveStatus = (draft: AutosaveDraft | undefined) =>
  draft?.status === "waiting" ? (draft.waitingError ?? draft.status) : draft?.status;

const queueAutosave = (
  model: { autosaves: Readonly<Record<string, AutosaveDraft>>; autosaveRevision: number },
  kind: AutosaveDraft["kind"],
  id: string,
  fields: AutosaveDraft["fields"],
) => {
  const key = recordKey(kind, id);
  const previous = model.autosaves[key];
  const previousStatus = displayedAutosaveStatus(previous);
  const revision = model.autosaveRevision + 1;
  const draft = AutosaveDraft.make({
    kind,
    id,
    revision,
    fields: { ...previous?.fields, ...fields },
    status: previous?.status === "saving" ? "saving" : "waiting",
    waitingError: previousStatus === "failed" || previousStatus === "invalid" ? previousStatus : undefined,
  });
  return {
    changes: { autosaveRevision: revision, autosaves: { ...model.autosaves, [key]: draft } },
    command: waitForAutosave.make({ key, revision }),
  };
};

export const withoutAutosave = (drafts: Readonly<Record<string, AutosaveDraft>>, key: string) =>
  Object.fromEntries(Object.entries(drafts).filter(([draftKey]) => key !== draftKey));

export const autosaveUpdates = {
  ChangedEditorField: ($, { name, value }) => {
    const { editor, editorClosing, busy } = $.model;
    if (!editor || editorClosing || busy || editor.fields[name] === value) return $.model;
    const updated = { ...editor, fields: { ...editor.fields, [name]: value } };
    if (editor.id === null || (editor.kind !== "task" && (editor.kind !== "project" || !isProjectDetail(name))))
      return $.evolve({ editor: updated });
    const autosave = queueAutosave($.model, editor.kind, editor.id, { [name]: value });
    return $.evolve({ editor: updated, ...autosave.changes }).run(autosave.command);
  },
  ChangedNote: ($, { id, fields }) => {
    if ($.model.busy) return $.model;
    const autosave = queueAutosave($.model, "note", id, fields);
    return $.evolve({ ...autosave.changes, notice: "" }).run(autosave.command);
  },
  ChangedTaskPageField: ($, { id, name, value }) => {
    if ($.model.busy || $.model.route._tag !== "task" || $.model.route.params.id !== id) return $.model;
    const autosave = queueAutosave($.model, "task", id, { [name]: value });
    return $.evolve(autosave.changes).run(autosave.command);
  },
  ChangedProjectPageField: ($, { id, name, value }) => {
    if ($.model.busy || $.model.route._tag !== "project" || $.model.route.params.id !== id) return $.model;
    if (!isProjectDetail(name))
      return $.send(ProjectSettings, { _tag: "Changed", name, value });
    const autosave = queueAutosave($.model, "project", id, { [name]: value });
    return $.evolve(autosave.changes).run(autosave.command);
  },
  AutosaveDue: ($, { key, revision, startedAt }) => {
    const draft = $.model.autosaves[key];
    if (!draft || draft.revision !== revision || draft.status !== "waiting" || $.model.pendingRecords.includes(key))
      return $.model;
    const attempt = { key, revision, startedAt, fields: draft.fields };
    const result = Command.match({
      onSuccess: () => Message.AutosaveResponded({ ...attempt, failed: false }),
      onFailure: () => Message.AutosaveResponded({ ...attempt, failed: true }),
    });
    const params = { id: draft.id };
    const command =
      draft.kind === "task"
        ? Option.map(decodeTaskChanges(draft.fields), (payload) => UpdateTask.make({ params, payload }).pipe(result))
        : draft.kind === "project"
          ? Option.map(decodeProjectChanges(draft.fields), (payload) =>
              UpdateProject.make({ params, payload }).pipe(result),
            )
          : Option.map(decodeNoteChanges(draft.fields), (payload) => UpdateNote.make({ params, payload }).pipe(result));
    if (command._tag === "None") {
      return $.evolve({ autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "invalid" } } });
    }
    return $.evolve({ autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "saving" } } }).run(command.value);
  },
  AutosaveResponded: ($, { key, revision, startedAt, failed, fields }) =>
    $.run(finishAutosave.make({ key, revision, startedAt, failed, fields })),
  AutosaveSettled: ($, { key, revision, failed, fields: submitted }) => {
    const draft = $.model.autosaves[key];
    if (!draft) return $.model;
    if (draft.revision !== revision) {
      const fields = failed
        ? draft.fields
        : Object.fromEntries(Object.entries(draft.fields).filter(([name, value]) => submitted[name] !== value));
      if (Object.keys(fields).length === 0) {
        return $.evolve({ autosaves: withoutAutosave($.model.autosaves, key) });
      }
      return $.evolve({
        autosaves: {
          ...$.model.autosaves,
          [key]: { ...draft, fields, status: "waiting", waitingError: failed ? "failed" : undefined },
        },
      }).run(waitForAutosave.make({ key, revision: draft.revision }));
    }
    return $.evolve({
      autosaves: failed
        ? { ...$.model.autosaves, [key]: { ...draft, status: "failed" } }
        : withoutAutosave($.model.autosaves, key),
    });
  },
  RetryAutosave: ($, { key }) => {
    const draft = $.model.autosaves[key];
    if (draft?.status !== "failed") return $.model;
    return $.evolve({
      autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "waiting", waitingError: "failed" } },
    }).run(waitForAutosave.make({ key, revision: draft.revision }));
  },
} satisfies PlannerUpdates;
