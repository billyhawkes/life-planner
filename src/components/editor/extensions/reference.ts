import { FolderOpen, ListTodo, StickyNote } from "@krak-stack/registry/lucide-effect";
import Mention, { type MentionOptions } from "@tiptap/extension-mention";
import { Schema } from "effect";
import { Reference, referenceNodeName } from "@/lib/description";
import { PlannerRoute } from "@/router";
import { referenceSuggestion, type ReferenceSearch } from "./reference-suggestion";

type ReferenceOptions = MentionOptions<Reference, Reference> & { search?: ReferenceSearch };
type ReferenceStorage = { search: ReferenceSearch | undefined; failed: boolean };

declare module "@tiptap/core" {
  interface Storage {
    plannerReference: ReferenceStorage;
  }
}

export const referenceEvent = "planner-open-reference";

const referenceIcons = { task: ListTodo, note: StickyNote, project: FolderOpen };
const referenceSelector = "a[data-planner-reference]";

const readReference = (link: HTMLElement) => {
  const attrs = { kind: link.dataset.plannerReference, id: link.dataset.recordId, label: link.lastChild?.textContent };
  return Schema.is(Reference)(attrs) ? attrs : false;
};

const openReferenceLink = (event: MouseEvent) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>(referenceSelector);
  const reference = link && readReference(link);
  if (!reference) return;
  event.preventDefault();
  link.dispatchEvent(new CustomEvent(referenceEvent, { bubbles: true, detail: reference }));
};

export const ReferenceExtension = Mention.extend<ReferenceOptions, ReferenceStorage>({
  name: referenceNodeName,
  priority: 110,
  addStorage() {
    return { search: this.options.search, failed: false };
  },
  onBeforeCreate({ editor }) {
    editor.on("mount", () => {
      const { dom } = editor.view;
      dom.addEventListener("click", openReferenceLink);
      editor.once("unmount", () => dom.removeEventListener("click", openReferenceLink));
    });
  },
  addAttributes: () => ({ kind: {}, id: {}, label: {} }),
  renderText: ({ node }) => node.attrs.label,
  renderHTML({ node }) {
    const attrs = node.attrs;
    if (!Schema.is(Reference)(attrs)) return ["span", "Invalid reference"];
    const { kind, id, label } = attrs;
    return ["a", {
      href: PlannerRoute[kind].href({ params: { id } }),
      "aria-haspopup": "dialog", contenteditable: "false",
      "aria-label": `${kind}: ${label}`,
      "data-planner-reference": kind, "data-record-id": id,
      title: `Open ${kind}: ${label}`,
      class: "cursor-pointer rounded-md bg-muted px-1.5 py-0.5 text-sm font-medium text-foreground! no-underline! hover:bg-accent",
    }, ["http://www.w3.org/2000/svg svg", {
      class: "me-1 inline-block size-3.5 align-[-0.125em] text-muted-foreground",
      "aria-hidden": "true", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
      "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round",
    }, ...(referenceIcons[kind].iconNode ?? [])], label];
  },
  parseHTML: () => [{ tag: referenceSelector, priority: 1100, getAttrs: readReference }],
}).configure({
  deleteTriggerWithBackspace: true,
  suggestion: referenceSuggestion,
});
