import { Extension, isAtStartOfNode } from "@tiptap/core";
import { Selection, type EditorState } from "@tiptap/pm/state";

export const atDescriptionStart = ({ selection, doc }: EditorState) =>
  selection.empty && selection.eq(Selection.atStart(doc));

export const prependTitleLine = (state: EditorState, text: string) => {
  const { schema, doc, tr } = state;
  const line = schema.node("paragraph", null, text ? schema.text(text) : undefined);
  const empty = doc.childCount === 1 && doc.firstChild?.eq(schema.node("paragraph"));
  tr.replaceWith(0, empty ? doc.content.size : 0, line);
  return tr.setSelection(Selection.atStart(tr.doc)).setMeta("addToHistory", false);
};

export const joinTitleLine = (state: EditorState, capacity: number) => {
  const line = state.doc.firstChild;
  if (!atDescriptionStart(state) || line?.type.name !== "paragraph") return;
  const text = line.firstChild;
  if (!text?.isText || text.marks.length || text.nodeSize > capacity || /[\r\n]/.test(text.textContent)) return;
  const next = line.maybeChild(1);
  if (next && next.type.name !== "hardBreak") return;
  const tr = next ? state.tr.delete(1, 1 + text.nodeSize + next.nodeSize) : state.tr.deleteRange(0, line.nodeSize);
  return { text: text.textContent, tr: tr.setMeta("addToHistory", false) };
};

export const updateTitle = (title: HTMLInputElement, value: string) => {
  if (title.value === value) return;
  title.value = value;
  title.dispatchEvent(new Event("input", { bubbles: true }));
};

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
        const caret = title.value.length;
        const join = joinTitleLine(editor.state, title.maxLength - caret);
        const deletion = join?.tr ?? deleteEmptyLine(editor.state);
        if (deletion) editor.view.dispatch(deletion);
        if (toTitle) {
          title.focus();
          if (join) updateTitle(title, title.value + join.text);
          title.setSelectionRange(caret, caret);
        }
        return toTitle || !!deletion;
      },
    };
  },
});
