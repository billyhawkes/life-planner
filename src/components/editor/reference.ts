import type { Editor, TiptapEditorHTMLElement } from "@tiptap/core";
import { Effect, Queue, Schema, Stream } from "effect";
import { Command, Mount } from "effect/ui";
import { Reference, referenceNodeName } from "@/lib/description";
import { atDescriptionStart, prependTitleLine, updateTitle } from "./extensions/description-navigation";
import { bindReferenceSearch, type ReferenceServices } from "./reference-search";

export { Reference };
export const ReferenceRequest = Schema.Struct({ token: Schema.String, text: Schema.String });
export type ReferenceRequest = typeof ReferenceRequest.Type;

// Only the token travels through the planner while the task form owns focus.
type Target = (reference: Reference) => boolean;
const targets = new Map<string, Target>();

export const registerReferenceTarget = (insert: Target) => {
  const token = crypto.randomUUID();
  targets.set(token, insert);
  return { token, dispose: () => targets.delete(token) };
};

const rememberSelection = (editor: Editor) => {
  const { doc, selection: { empty, from, to, $from } } = editor.state;
  const range = empty ? { from: $from.start(), to: $from.end() } : { from, to };
  return registerReferenceTarget((attrs) => {
    if (editor.isDestroyed || !editor.state.doc.eq(doc)) return false;
    const inserted = editor.commands.insertContentAt(range, { type: referenceNodeName, attrs });
    return inserted && !editor.state.doc.eq(doc);
  });
};

export const InsertReference = Command.make(
  "InsertReference", { args: { token: Schema.String, reference: Reference } },
  ({ token, reference }) => Effect.sync(() => {
    const insert = targets.get(token);
    targets.delete(token);
    return insert?.(reference) ?? false;
  }),
);

export const DescriptionInteractions = Mount.makeStream(
  "DescriptionInteractions", { args: {} },
  (fields: HTMLElement) => Stream.callback<ReferenceRequest, never, ReferenceServices>((queue) => Effect.gen(function* () {
    const title = fields.querySelector<HTMLInputElement>("[data-editor-title]");
    if (!title) return;
    yield* bindReferenceSearch(fields);
    const currentEditor = () => fields.querySelector<TiptapEditorHTMLElement>(".tiptap")?.editor;
    let pending: ReturnType<typeof rememberSelection> | undefined;
    const capture = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const text = event.detail;
      if (typeof text !== "string") return;
      const editor = currentEditor();
      if (!editor || event.target !== editor.view.dom) return;
      pending?.dispose();
      pending = rememberSelection(editor);
      Queue.offerUnsafe(queue, { token: pending.token, text });
    };
    const keydown = (event: KeyboardEvent) => {
      if (title.disabled || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target === title && event.key === "Enter") {
        event.preventDefault();
        const editor = currentEditor();
        if (!editor?.isEditable) return;
        const start = title.selectionStart ?? title.value.length;
        const rest = title.value.slice(title.selectionEnd ?? start);
        editor.view.dispatch(prependTitleLine(editor.state, rest));
        updateTitle(title, title.value.slice(0, start));
        editor.commands.focus("start");
      }
      // A held Backspace must never carry over into the title.
      if (event.key === "Backspace" && event.repeat) {
        const editor = currentEditor();
        if (editor && event.target === editor.view.dom && atDescriptionStart(editor.state)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    };
    const signal = yield* Effect.abortSignal;
    fields.addEventListener("planner-reference", capture, { signal });
    fields.addEventListener("keydown", keydown, { signal, capture: true });
    yield* Effect.addFinalizer(() => Effect.sync(() => pending?.dispose()));
  })),
);
