import { editorPageActions } from "@/components/editor/modal";
import { NoteEditor } from "@/services/notes/client/components/editor";
import { Action } from "@/lib/editor";
import { AppDef, Message } from "@/planner-model";
import { type PageData } from "@/components/page-data";
import { type EditorFeedback } from "@/components/editor/feedback";

export const notePage = AppDef.fragment(
  (
    h,
    id: string,
    { opts, note, noteId, noteDraft }: PageData,
    { autosaveIndicator, noteAutosaveFeedback }: EditorFeedback,
  ) => {
    return h.div.class("relative grid min-w-0 gap-2", note && "[--planner-name-action-inset:4rem]").children(
      NoteEditor(h, {
        key: id,
        props: {
          id: noteId,
          busy: opts.busy,
          draft: noteDraft ?? {},
        },
        onEmit: {
          ReferenceRequested: ({ text, token }) => Message.ReferenceRequested({ text, token }),
          Save: ({ fields }) => opts.act(Action.Save({ editor: { kind: "note", id: null, fields } })),
          Changed: ({ fields }) => (noteId === null ? undefined : Message.ChangedNote({ id: noteId, fields })),
        },
      }),
      noteId !== null && noteAutosaveFeedback(noteId),
      h.div.class("absolute end-0 top-1").children(
        editorPageActions(h, {
          item: "note",
          busy: opts.busy,
          remove: note ? opts.remove({ kind: "note", id: note.id }) : undefined,
          autosave: note ? autosaveIndicator("note", note.id) : undefined,
        }),
      ),
    );
  },
);
