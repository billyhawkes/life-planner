import { shift } from "@floating-ui/dom";
import type { MentionOptions } from "@tiptap/extension-mention";
import type { EditorState } from "@tiptap/pm/state";
import { referenceNodeName, type Reference } from "@/lib/description";

type ReferenceSuggestion = MentionOptions<Reference, Reference>["suggestion"];
export type ReferenceSearch = NonNullable<ReferenceSuggestion["items"]>;

export const canTriggerReference = ({ doc, selection, storedMarks }: EditorState, from: number) => {
  const start = doc.resolve(from);
  if (!selection.empty || start.parent.type.spec.code ||
    (storedMarks ?? selection.$from.marks()).some((mark) => mark.type.spec.code)) return false;
  const before = start.nodeBefore;
  return !before || before.type.name === "hardBreak" || /\s$/.test(before.text ?? "");
};

export const referenceSuggestion: ReferenceSuggestion = {
  allowedPrefixes: null,
  allow: ({ editor, state, range }) => !!editor.storage.plannerReference.search &&
    !editor.view.composing && canTriggerReference(state, range.from),
  async items(props) {
    const storage = props.editor.storage.plannerReference;
    storage.failed = false;
    try {
      return await storage.search?.(props) ?? [];
    } catch {
      if (!props.signal.aborted) storage.failed = true;
      return [];
    }
  },
  // Mention's default command appends a space, including before punctuation.
  command: ({ editor, range, props }) => editor.commands.insertContentAt(range, { type: referenceNodeName, attrs: props }),
  floatingUi: { strategy: "fixed", middleware: [shift({ padding: 8 })] },
  render: () => {
    let input: HTMLElement;
    let list: HTMLElement;
    let unmount: () => void;
    let loadingTimer: number | undefined;
    let options: HTMLElement[] = [];
    let index = 0;
    const select = (next: number) => {
      options[index]?.setAttribute("aria-selected", "false");
      index = next;
      const active = options[index];
      if (!active) return;
      active.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", active.id);
      active.scrollIntoView({ block: "nearest" });
    };
    const status = (text: string) => {
      const message = list.ownerDocument.createElement("div");
      message.role = "status";
      message.className = "px-3 py-4 text-center text-sm text-muted-foreground";
      message.textContent = text;
      list.inert = false;
      list.replaceChildren(message);
      if (!list.matches(":popover-open")) list.showPopover();
    };
    return {
      onStart({ editor, mount }) {
        input = editor.view.dom;
        list = input.ownerDocument.createElement("div");
        list.id = `references-${crypto.randomUUID()}`;
        list.role = "listbox";
        list.ariaLabel = "Insert reference";
        list.popover = "manual";
        list.className = "reference-menu inset-auto m-0 w-72! max-w-[90vw] max-h-60 overflow-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md";
        list.onmousedown = (event) => event.preventDefault();
        input.setAttribute("aria-controls", list.id);
        input.parentElement?.append(list);
        unmount = mount(list);
      },
      onUpdate({ editor, items, command, loading }) {
        window.clearTimeout(loadingTimer);
        input.removeAttribute("aria-activedescendant");
        list.ariaBusy = String(!!loading);
        options = [];
        if (loading) {
          // Cached searches resolve before the next paint. Avoid flashing a loading row.
          list.inert = true;
          loadingTimer = window.setTimeout(() => status("Searching…"), 150);
          return;
        }
        list.inert = false;
        if (!items.length) return status(editor.storage.plannerReference.failed
          ? "Could not load references." : "No matching references");
        options = items.map((item, i) => {
          const option = list.ownerDocument.createElement("div");
          option.id = `${list.id}-${i}`;
          option.role = "option";
          option.className = "cursor-pointer truncate rounded px-2 py-1.5 hover:bg-accent aria-selected:bg-accent";
          option.dataset.kind = item.kind;
          option.ariaLabel = `${item.kind}: ${item.label}`;
          option.textContent = item.label;
          option.onclick = () => command(item);
          return option;
        });
        list.replaceChildren(...options);
        if (!list.matches(":popover-open")) list.showPopover();
        select(0);
      },
      onKeyDown({ event }) {
        if (event.key === "Escape") event.stopPropagation();
        const count = options.length;
        if (!count || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
        if (event.key === "Enter") options[index]?.click();
        else if (event.key === "ArrowDown") select((index + 1) % count);
        else if (event.key === "ArrowUp") select((index + count - 1) % count);
        else return false;
        return true;
      },
      onExit() {
        window.clearTimeout(loadingTimer);
        unmount();
        list.remove();
        input.removeAttribute("aria-controls");
        input.removeAttribute("aria-activedescendant");
      },
    };
  },
};
