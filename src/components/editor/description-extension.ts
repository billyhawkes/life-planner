import { Extension, type Command, type TiptapEditorHTMLElement } from "@tiptap/core";
import { AtSign, ListPlus } from "@krak-stack/registry/lucide-effect";
import { referenceNode, rememberSelection, type ReferenceRequest } from "./reference";
import type { EditorConfiguration } from "@krak-stack/registry/rich-text-editor/html";
import { Plugin, PluginKey, Selection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { Effect, Queue, Stream } from "effect";
import { Mount } from "effect/ui";

const descriptionKey = new PluginKey("plannerDescription");

const plain = (event: KeyboardEvent) =>
  !event.defaultPrevented && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

export const atDescriptionStart = ({ selection, doc }: EditorState) =>
  selection.empty && selection.eq(Selection.atStart(doc));

export const deleteEmptyLine = (state: EditorState) => {
  const { empty, $from } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parentOffset !== 0) return;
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

const focusTitle = (title: HTMLInputElement) => {
  title.focus();
  title.setSelectionRange(title.value.length, title.value.length);
};

export const taskText = ({ doc, selection }: EditorState) => {
  const { empty, from, to, $from } = selection;
  return doc.textBetween(empty ? $from.start() : from, empty ? $from.end() : to, " ",
    (node) => node.type.name === referenceNode.name ? node.attrs.label : " ")
    .replace(/\s+/g, " ").trim();
};

const openReference = (dom: HTMLElement, text: string | null, typed = false) =>
  dom.dispatchEvent(new CustomEvent("planner-reference", { bubbles: true, detail: { text, typed } }));

const requestReference = (create: boolean): Command => ({ state, view, dispatch }) => {
  const text = create ? taskText(state) : null;
  if (text === "" || !view.editable || view.composing || state.selection.$from.parent.type.spec.code) return false;
  if (dispatch) openReference(view.dom, text);
  return true;
};
const captureTask = requestReference(true);
const pickReference = requestReference(false);

const descriptionExtension = Extension.create({
  name: "plannerDescription",
  priority: 110,
  addProseMirrorPlugins() {
    return [new Plugin({
      key: descriptionKey,
      props: {
        handleKeyDown: (view, event) => {
          if (event.key !== "Backspace" || !plain(event) || !view.editable) return false;
          const title = view.dom.closest("[data-description-fields]")?.querySelector<HTMLInputElement>("[data-editor-title]");
          if (!title || title.disabled) return false;
          const toTitle = atDescriptionStart(view.state);
          const deletion = deleteEmptyLine(view.state);
          if (!toTitle && !deletion) return false;
          if (deletion) view.dispatch(deletion);
          if (toTitle && !event.repeat) focusTitle(title);
          return true;
        },
      },
    })];
  },
});

export const canTriggerReference = ({ selection, storedMarks }: EditorState) => {
  const { $from, empty } = selection;
  if (!empty || $from.parent.type.spec.code || (storedMarks ?? $from.marks()).some((mark) => mark.type.spec.code)) return false;
  const before = $from.nodeBefore;
  return !before || before.type.name === "hardBreak" || /\s$/.test(before.text ?? "");
};

export const typeReferenceTrigger = (view: Pick<EditorView, "state" | "dispatch">, from: number) => {
  const tr = view.state.tr.insertText("@", from, from);
  view.dispatch(tr);
  const { selection, doc } = view.state;
  return selection.empty && selection.from === from + 1 && doc.eq(tr.doc) &&
    selection.$from.nodeBefore?.text?.endsWith("@") === true;
};

const referenceShortcut = Extension.create({
  name: "plannerReferenceShortcut",
  priority: 110,
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleTextInput(view, from, to, text) {
          if (text !== "@" || view.composing || !view.editable || from !== to ||
            from !== view.state.selection.from || !canTriggerReference(view.state)) return false;
          // Keep the literal @ on dismissal. Only a successful pick replaces it.
          if (typeReferenceTrigger(view, from)) openReference(view.dom, null, true);
          return true;
        },
      },
    })];
  },
  addKeyboardShortcuts() {
    const pick = () => this.editor.commands.command(pickReference);
    return { "Ctrl-k": pick, "Meta-k": pick };
  },
});
const taskShortcut = Extension.create({
  name: "plannerTaskShortcut",
  priority: 110,
  addKeyboardShortcuts() {
    const capture = () => this.editor.commands.command(captureTask);
    return { "Ctrl-Shift-Enter": capture, "Meta-Shift-Enter": capture };
  },
});

export const navigation: EditorConfiguration = {
  extensions: (defaults) => [...defaults, referenceNode, descriptionExtension],
};
const referenceButton = { id: "reference", label: "Insert reference", icon: AtSign, command: pickReference };
export const referencePicker: EditorConfiguration = {
  extensions: (defaults) => [...defaults, referenceNode, descriptionExtension, referenceShortcut],
  toolbar: (defaults) => [...defaults, referenceButton],
};
export const taskCapture: EditorConfiguration = {
  extensions: (defaults) => [...defaults, referenceNode, descriptionExtension, referenceShortcut, taskShortcut],
  toolbar: (defaults) => [
    ...defaults,
    referenceButton,
    { id: "createTask", label: "New task from text", icon: ListPlus, command: captureTask },
  ],
};

export const DescriptionInteractions = Mount.makeStream(
  "DescriptionInteractions", { args: {} },
  (fields: HTMLElement) => Stream.callback<ReferenceRequest>((queue) => Effect.gen(function* () {
    const title = fields.querySelector<HTMLInputElement>("[data-editor-title]");
    if (!title) return;
    let pending: ReturnType<typeof rememberSelection> | undefined;
    const capture = (event: Event) => {
      if (!(event instanceof CustomEvent) || !event.detail) return;
      const { text, typed } = event.detail;
      if (text !== null && typeof text !== "string") return;
      const editor = fields.querySelector<TiptapEditorHTMLElement>(".tiptap")?.editor;
      if (!editor || event.target !== editor.view.dom) return;
      pending?.dispose();
      pending = rememberSelection(editor, typed ? "trigger" : text !== null && editor.state.selection.empty ? "block" : "selection");
      Queue.offerUnsafe(queue, { token: pending.token, text });
    };
    const keydown = (event: KeyboardEvent) => {
      if (!plain(event) || title.disabled) return;
      const source = fields.querySelector("textarea");
      if (event.target === title && event.key === "Enter") {
        event.preventDefault();
        if (source) {
          source.focus();
          source.setSelectionRange(0, 0);
        } else {
          fields.querySelector<TiptapEditorHTMLElement>(".tiptap")?.editor?.commands.focus("start");
        }
      } else if (source && event.target === source && event.key === "Backspace" &&
        source.selectionStart === 0 && source.selectionEnd === 0) {
        event.preventDefault();
        if (source.value.startsWith("\n")) {
          source.setRangeText("", 0, 1, "start");
          source.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
        }
        if (!event.repeat) focusTitle(title);
      }
    };
    fields.addEventListener("planner-reference", capture);
    fields.addEventListener("keydown", keydown, true);
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      pending?.dispose();
      fields.removeEventListener("planner-reference", capture);
      fields.removeEventListener("keydown", keydown, true);
    }));
  })),
);
