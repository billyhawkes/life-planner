import { RichTextEditor } from "@krak-stack/registry/rich-text-editor/html";
import { emptyRichText } from "@krak-stack/registry/rich-text/model";
import { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Textarea } from "@/components/effectcn/textarea";
import { navigation, referencePicker, taskCapture } from "./editor/description-extension";
import { referenceLabel, referenceNode } from "./editor/reference";

const storedDocument = Schema.fromJsonString(RichTextDocument);
const decodeDocument = Schema.decodeOption(storedDocument);
const encodeDocument = Schema.encodeSync(storedDocument);
const emptyValue = encodeDocument(emptyRichText());

// Only legacy descriptions need Markdown import. Leave them untouched until edited.
const legacyMarkdown = new MarkdownManager({
  extensions: [
    StarterKit,
    TaskList,
    TaskItem.configure({ nested: true }),
    referenceNode,
  ],
});

const editors = { create: taskCapture, pick: referencePicker, basic: navigation };

const readStored = (source: string) =>
  source.trimStart().startsWith("{") ? Option.getOrUndefined(decodeDocument(source)) : undefined;

const readLegacy = (source: string) => {
  if (!source) return emptyRichText();
  // Tiptap can silently drop unsupported nodes on import. Keep those documents
  // editable as source so an unrelated edit cannot erase their content.
  let unsupported = false;
  // This synchronous visitor never returns a promise.
  void legacyMarkdown.instance.walkTokens(legacyMarkdown.instance.lexer(source), (token) => {
    unsupported ||= token.type === "image" || token.type === "table" ||
      (token.type === "heading" && token.depth > 3) ||
      (token.type === "html" && !/^<\/?u>$/i.test(token.raw));
  });
  if (unsupported) return null;
  const document = legacyMarkdown.parse(source);
  if (!Schema.is(RichTextDocument)(document)) return null;
  return document.content?.length ? document : emptyRichText();
};

const readDocument = (source: string) => readStored(source) ?? readLegacy(source);

// Older descriptions can still contain an encoded arrow after Markdown parsing.
const decodeArrows = (text: string) => text.replace(/-&(?:amp;)?gt;/g, "->");

// Avoid rebuilding the editor schema for every row in a record list.
const previewText = (node: RichTextDocument, legacy: boolean): string => {
  const label = referenceLabel(node);
  if (label) return label;
  if (node.type === "hardBreak") return "\n";
  if (node.type === "codeBlock") return node.content?.map(({ text }) => text).join("") ?? "";
  if (node.text !== undefined)
    return !legacy || node.marks?.some(({ type }) => type === "code") ? node.text : decodeArrows(node.text);
  const inline = node.type === "paragraph" || node.type === "heading";
  return node.content?.map((child) => previewText(child, legacy)).join(inline ? "" : "\n") ?? "";
};

export const descriptionPreview = (source: string) => {
  if (!source) return "";
  const stored = readStored(source);
  if (stored) return previewText(stored, false);
  const document = readLegacy(source);
  return document ? previewText(document, true) : decodeArrows(source);
};

const Message = UiSchema.TaggedEnum({
  ValueChanged: {},
  DocumentChanged: { document: RichTextDocument },
  SourceChanged: { value: Schema.String },
  SourceFocused: {},
  SourceBlurred: {},
});
const Events = UiSchema.TaggedEnum({ Changed: { value: Schema.String } });

export const RichTextDescription = Html.component({
  name: "RichTextDescription",
  props: Schema.Struct({
    name: Schema.String,
    label: Schema.String,
    placeholder: Schema.String,
    value: Schema.String,
    disabled: Schema.Boolean,
    references: Schema.optional(Schema.Literals(["create", "pick"])),
  }),
  model: Schema.Struct({
    value: Schema.String,
    document: Schema.NullOr(RichTextDocument),
    pendingValues: Schema.Array(Schema.String),
    sourceFocused: Schema.Boolean,
  }),
  message: Message,
  events: Events,
  restore: false,
}).make({
  init: ({ props: { value } }) => ({ value, document: readDocument(value), pendingValues: [], sourceFocused: false }),
  onPropsChange: (props, previous) => props.value !== previous.value ? Message.ValueChanged() : undefined,
  update: {
    ValueChanged: ($) => {
      const { value } = $.props;
      const acknowledged = $.model.pendingValues.lastIndexOf(value);
      if (acknowledged >= 0) return $.evolve({ pendingValues: $.model.pendingValues.slice(acknowledged + 1) });
      return $.evolve({ value, document: readDocument(value), pendingValues: [] });
    },
    DocumentChanged: ($, { document }) => {
      const value = encodeDocument(document);
      if (value === $.model.value) return $.model;
      // Tiptap owns the live document. A single keystroke can emit intermediate
      // documents that would reset the caret if passed back as replacements.
      return $.evolve({ value, pendingValues: [...$.model.pendingValues, value] }).emit(Events.Changed({ value }));
    },
    SourceChanged: ($, { value }) => $.emit(Events.Changed({ value })),
    SourceFocused: ($) => $.evolve({ sourceFocused: true }),
    SourceBlurred: ($) => $.evolve({ sourceFocused: false }),
  },
  view: (h, { value, document, sourceFocused }) => {
    const { name, label, placeholder, disabled } = h.props;
    return h.div.class("group/description relative grid min-w-0").children(
      document && !sourceFocused && (!value || value === emptyValue) &&
        h.span.attr("aria-hidden", "true")
          .class("pointer-events-none absolute start-1 top-0 text-base leading-7 text-muted-foreground group-focus-within/description:hidden")
          .children(placeholder),
      document && !sourceFocused
        ? RichTextEditor(h, {
          ...editors[h.props.references ?? "basic"],
          props: {
            value: document,
            disabled,
            label,
            compact: true,
            className: "border-0! bg-transparent! ring-0! " +
              "[&_.tiptap]:min-h-[var(--planner-markdown-height,9rem)]! [&_.tiptap]:px-1! [&_.tiptap]:pt-0!",
          },
          onEmit: { Changed: ({ value }) => Message.DocumentChanged({ document: value }) },
        })
        : Textarea(h, {
          autoResize: true,
          class: "min-h-[var(--planner-markdown-height,9rem)] border-0 bg-transparent px-1 pt-0 pb-3 shadow-none focus-visible:ring-0",
        })
          .attrs({
            "aria-label": `${label} (Markdown source)`,
            placeholder,
            disabled: disabled ? "" : undefined,
          })
          .prop("value", value)
          .on("focus", Message.SourceFocused())
          .on("blur", Message.SourceBlurred())
          .on("input", ({ value }) => Message.SourceChanged({ value })),
      h.input.attrs({ type: "hidden", name, value }),
    );
  },
});
