import { FolderOpen, ListTodo, StickyNote } from "@krak-stack/registry/lucide-effect";
import { Node, type Editor, type JSONContent } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { PlannerRoute } from "@/router";

export const Reference = Schema.Struct({
  kind: Schema.Literals(["task", "note", "project"]),
  id: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
});
export type Reference = typeof Reference.Type;
export const referenceEvent = "planner-open-reference";
export const ReferenceRequest = Schema.Struct({ token: Schema.String, text: Schema.NullOr(Schema.String) });
export type ReferenceRequest = typeof ReferenceRequest.Type;

const nodeName = "plannerReference";
const referenceIcons = { task: ListTodo, note: StickyNote, project: FolderOpen };
const encode = (value: string) => encodeURIComponent(value.replace(/\p{Cs}/gu, "�")).replaceAll("%20", " ");
const decode = (value: string) => {
  try { return decodeURIComponent(value); } catch { return undefined; }
};

export const referenceNode = Node.create({
  name: nodeName,
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({ kind: {}, id: {}, label: {} }),
  renderText: ({ node }) => node.attrs.label,
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleDOMEvents: {
          click(view, event) {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
            const link = event.target instanceof Element && event.target.closest("a[data-planner-reference]");
            if (!link) return false;
            const node = view.state.doc.nodeAt(view.posAtDOM(link, 0, -1));
            if (node?.type.name !== nodeName || !Schema.is(Reference)(node.attrs)) return false;
            event.preventDefault();
            view.dom.dispatchEvent(new CustomEvent(referenceEvent, { bubbles: true, detail: node.attrs }));
            return true;
          },
        },
      },
    })];
  },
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
    }, ...referenceIcons[kind].iconNode], label];
  },
  parseHTML: () => [{
    tag: "a[data-planner-reference]",
    priority: 1100,
    getAttrs: (element) => {
      const attrs = { kind: element.dataset.plannerReference, id: element.dataset.recordId, label: element.lastChild?.textContent };
      return Schema.is(Reference)(attrs) ? attrs : false;
    },
  }],
  markdownTokenizer: {
    name: nodeName, level: "inline",
    start: (source) => source.indexOf("[["),
    tokenize(source) {
      const match = /^\[\[(task|note|project):([^|\]\n]+)\|([^\]\n]+)\]\]/.exec(source);
      if (!match) return;
      const attributes = { kind: match[1], id: decode(match[2]!), label: decode(match[3]!) };
      if (Schema.is(Reference)(attributes)) return { type: nodeName, raw: match[0], attributes };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode(nodeName, token.attributes),
  renderMarkdown({ attrs }) {
    return Schema.is(Reference)(attrs) ? `[[${attrs.kind}:${encode(attrs.id)}|${encode(attrs.label)}]]` : "";
  },
});

export const referenceLabel = (node: JSONContent) =>
  node.type === nodeName && Schema.is(Reference)(node.attrs) ? node.attrs.label : undefined;

// Keep ProseMirror state local to the mounted editor. Only the token travels
// through the planner while a picker or task form owns focus.
type Target = (reference: Reference) => boolean;
const targets = new Map<string, Target>();

export const registerReferenceTarget = (insert: Target) => {
  const token = crypto.randomUUID();
  targets.set(token, insert);
  return { token, dispose: () => targets.delete(token) };
};

export const rememberSelection = (editor: Editor, source: "block" | "trigger" | "selection") => {
  const { doc, selection: { from, to, $from } } = editor.state;
  const range = source === "block" ? { from: $from.start(), to: $from.end() }
    : { from: source === "trigger" ? from - 1 : from, to };
  return registerReferenceTarget((attrs) => {
    if (editor.isDestroyed || !editor.state.doc.eq(doc)) return false;
    if (source === "trigger" && !$from.nodeBefore?.text?.endsWith("@")) return false;
    const inserted = editor.commands.insertContentAt(range, { type: nodeName, attrs });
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
