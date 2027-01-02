import { Extension, isAtStartOfNode } from "@tiptap/core";
import { Selection, type EditorState } from "@tiptap/pm/state";

export const atDescriptionStart = ({ selection, doc }: EditorState) =>
  selection.empty && selection.eq(Selection.atStart(doc));

export const deleteEmptyLine = (state: EditorState) => {
  const { $from } = state.selection;
  if (!isAtStartOfNode(state) || !$from.parent.isTextblock) return;
  const startsWithBreak = $from.parent.firstChild?.type.name === "hardBreak";
  if ($from.parent.content.size && !startsWithBreak) return;
  const before = $from.before();
  const tr = startsWithBreak
    ? state.tr.delete($from.pos, $from.pos + 1)
    : state.tr.deleteRange(before, $from.after());
  // A document needs at least one paragraph when it is empty.
  if (tr.doc.eq(state.doc)) return;
  const position = tr.doc.resolve(tr.mapping.map(before, -1));
  return tr.setSelection(Selection.near(position, -1)).setMeta("skipTrailingNode", true).scrollIntoView();
};

export const DescriptionNavigationExtension = Extension.create({
  name: "plannerDescriptionNavigation",
  priority: 110,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        if (!editor.isEditable || editor.view.composing || !isAtStartOfNode(editor.state)) return false;
        const title = editor.view.dom.closest("[data-description-fields]")?.querySelector<HTMLInputElement>("[data-editor-title]");
        if (!title || title.disabled) return false;
        const toTitle = atDescriptionStart(editor.state);
        const deletion = deleteEmptyLine(editor.state);
        if (deletion) editor.view.dispatch(deletion);
        if (toTitle) {
          title.focus();
          title.setSelectionRange(title.value.length, title.value.length);
        }
        return toTitle || !!deletion;
      },
    };
  },
});
