import { ProjectSettings } from "@/services/projects/client/project-settings";
import { Command, Router } from "effect/ui";
import { recordKey } from "@/lib/editor";
import { PlannerRoute } from "@/router";
import type { PlannerUpdates } from "@/planner-model";

export const editorUpdates = {
  OpenReference: ($, { reference: { kind, id } }) => {
    const { editor, editorParents, textTask, taskSource, error, busy, editorClosing, autosaves } = $.model;
    if (busy || editorClosing || $.model.pendingRecords.includes(recordKey(kind, id))) return $.model;
    if (editor?.kind === kind && editor.id === id) return $.model;
    // A backlink must not create a second editable copy of an open draft.
    if (editorParents.some(({ editor }) => editor.kind === kind && editor.id === id)) return $.model;
    return $.evolve({
      editorParents: editor ? [...editorParents, { editor, textTask, taskSource, error }] : [],
      editor: { kind, id, fields: autosaves[recordKey(kind, id)]?.fields ?? {} },
      textTask: null, taskSource: null, error: "", openMenu: null,
    });
  },
  Edit: ($, { editor, taskSource }) => {
    if ($.model.busy || (editor.id !== null && $.model.pendingRecords.includes(recordKey(editor.kind, editor.id))))
      return $.model;
    const next = $.evolve({
      editor:
        editor.id === null
          ? editor
          : {
              ...editor,
              fields: { ...editor.fields, ...$.model.autosaves[recordKey(editor.kind, editor.id)]?.fields },
            },
      editorClosing: false,
      taskSource: taskSource ?? null,
      palette: null,
      openMenu: null,
      error: "",
      notice: "",
    });
    return editor.kind === "project" && $.reads.projectSettings.open
      ? next.send(ProjectSettings, { _tag: "ToggledProjectSettings", open: false })
      : next;
  },
  OpenRecordPage: ($, { kind, id }) => {
    const params = { id };
    return kind === "project"
      ? $.run(Router.push(PlannerRoute, PlannerRoute.project({ params })).pipe(Command.asNoop))
      : $.evolve({ taskPageOrigin: { id, route: $.model.route } }).run(
          Router.push(PlannerRoute, PlannerRoute.task({ params })).pipe(Command.asNoop),
        );
  },
  CloseEditor: ($) =>
    $.model.busy || !$.model.editor || $.model.editorClosing
      ? $.model
      : $.evolve({ editorClosing: true, taskSource: null, openMenu: null, error: "" }),
  ExpandEditor: ($, { kind, id }) => {
    const { route, editor, editorClosing, busy } = $.model;
    if (busy || editorClosing || editor?.kind !== kind || editor.id !== id) return $.model;
    if (kind === "note") {
      return $.run(Router.push(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop));
    }
    if (kind === "project") {
      return $.run(Router.push(PlannerRoute, PlannerRoute.project({ params: { id } })).pipe(Command.asNoop));
    }
    return $.evolve({ taskPageOrigin: { id, route }, openMenu: null }).run(
      Router.push(PlannerRoute, PlannerRoute.task({ params: { id } })).pipe(Command.asNoop),
    );
  },
  // Closing only changes `open`; keep the dialog's payload until it exits.
  EditorExited: ($) => {
    if (!$.model.editorClosing || $.model.busy) return $.model;
    const parents = $.model.editorParents;
    const parent = parents.at(-1);
    return $.evolve({
      ...(parent ?? { editor: null }),
      editorParents: parents.slice(0, -1),
      editorClosing: false,
    });
  },
  CloseConfirmation: ($) =>
    $.model.busy || $.model.confirmationClosing
      ? $.model
      : $.evolve({ confirmationClosing: true, openMenu: null, error: "" }),
  ConfirmationExited: ($) =>
    $.model.confirmationClosing && !$.model.busy
      ? $.evolve({
          deleteTarget: null,
          timerPrompt: null,
          confirmationClosing: false,
          confirmationInEditor: false,
        })
      : $.model,
} satisfies PlannerUpdates;
