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
      editorClosing: $.model.editor?.kind === "note" || $.model.editorClosing,
    });
    return route._tag === "note" && route.params.id === newNoteId
      ? next.run(Router.replace(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop))
      : next;
  },
  NoteDeleted: ($, { id }) => {
    const { route, editor, editorClosing } = $.model;
    const next = $.evolve({
      busy: false,
      editorClosing: editorClosing || (editor?.kind === "note" && editor.id === id),
      confirmationClosing: true,
      notice: "Note deleted.",
      autosaves: withoutAutosave($.model.autosaves, recordKey("note", id)),
    });
    return route._tag === "note" && route.params.id === id
      ? next.run(Router.replace(PlannerRoute, PlannerRoute.notes()).pipe(Command.asNoop))
      : next;
  },
} satisfies PlannerUpdates;
