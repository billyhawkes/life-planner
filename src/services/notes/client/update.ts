import { Command, Router } from "effect/ui";
import { PlannerRoute } from "@/router";
import { newNoteId } from "@/routes/notes/route";
import { recordKey } from "@/lib/editor";
import { type PlannerUpdates } from "@/planner-model";
import { withoutAutosave } from "@/components/editor/autosave";

export const noteUpdates = {
  OpenNote: ($, { id }) => $.run(Router.push(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop)),
  NoteCreated: ($, { id }) => {
    const { route } = $.model;
    const next = $.evolve({
      busy: false,
      notice: "Note saved.",
      editorClosing: false,
      ...($.model.editor?.kind === "note" ? { editor: null } : {}),
    });
    return route._tag === "note" && route.params.id === newNoteId
      ? next.run(Router.replace(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop))
      : next;
  },
  NoteDeleted: ($, { id }) => {
    const { route, editor, editorParents } = $.model;
    const next = $.evolve({
      busy: false,
      editorClosing: false,
      deleteTarget: null, confirmationClosing: false, confirmationInEditor: false,
      ...(editor?.kind === "note" && editor.id === id ? {
        ...(editorParents.at(-1) ?? { editor: null }),
        editorParents: editorParents.slice(0, -1),
      } : {}),
      notice: "Note deleted.",
      autosaves: withoutAutosave($.model.autosaves, recordKey("note", id)),
    });
    return route._tag === "note" && route.params.id === id
      ? next.run(Router.replace(PlannerRoute, PlannerRoute.notes()).pipe(Command.asNoop))
      : next;
  },
} satisfies PlannerUpdates;
