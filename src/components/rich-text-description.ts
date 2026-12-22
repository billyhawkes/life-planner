import { RichTextEditor } from "@krak-stack/registry/rich-text-editor/html";
import { emptyRichText } from "@krak-stack/registry/rich-text/model";
import { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import CodeBlock from "@tiptap/extension-code-block";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Textarea } from "@/components/effectcn/textarea";

const markdown = new MarkdownManager({
  extensions: [
    StarterKit.configure({ paragraph: false, codeBlock: false }),
    Paragraph.extend({
      renderMarkdown(node, helpers, context) {
        return (this.parent?.(node, helpers, context) ?? "")
          .replace(/^( {0,3}\d{1,9})([.)])(?=[ \t]|$)/gm, "$1\\$2")
          .replace(/^( {0,3})(?=#{1,6}(?:[ \t]|$)|[-+](?:[ \t]|$)|[-=][ -=]*$)/gm, "$1\\");
      },
    }),
    CodeBlock.extend({
      renderMarkdown(node, helpers) {
        const code = helpers.renderChildren(node.content ?? []);
        let length = 3;
        for (const [run] of code.matchAll(/`{3,}/g)) length = Math.max(length, run.length + 1);
        const fence = "`".repeat(length);
        return `${fence}${node.attrs?.language ?? ""}\n${code}\n${fence}`;
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
  ],
});

const readDocument = (source: string) => {
  // Tiptap can silently drop unsupported nodes on import. Keep those documents
  // editable as source so an unrelated edit cannot erase their content.
  let unsupported = false;
  // This synchronous visitor never returns a promise.
  void markdown.instance.walkTokens(markdown.instance.lexer(source), (token) => {
    unsupported ||= token.type === "image" || token.type === "table" ||
      (token.type === "heading" && token.depth > 3) ||
      (token.type === "html" && !/^<\/?u>$/i.test(token.raw));
  });
  if (unsupported) return null;
  const document = markdown.parse(source);
  if (!Schema.is(RichTextDocument)(document)) return null;
  return document.content?.length ? document : emptyRichText();
};

const Message = UiSchema.TaggedEnum({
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
    maxLength: Schema.optional(Schema.Number),
  }),
  model: Schema.Struct({
    draft: Schema.NullOr(Schema.Struct({ value: Schema.String, document: RichTextDocument })),
    sourceFocused: Schema.Boolean,
  }),
  message: Message,
  events: Events,
  restore: false,
}).make({
  init: () => ({ draft: null, sourceFocused: false }),
  update: {
    DocumentChanged: ($, { document }) => {
      const value = markdown.serialize(document);
      // Echo the exact document while the parent holds its serialized value.
      // Parsing it back on each keystroke can lose selection and undo history.
      return $.evolve({ draft: { value, document } }).emit(Events.Changed({ value }));
    },
    SourceChanged: ($, { value }) => $.emit(Events.Changed({ value })),
    SourceFocused: ($) => $.evolve({ sourceFocused: true }),
    SourceBlurred: ($) => $.evolve({ sourceFocused: false }),
  },
  view: (h, { draft, sourceFocused }) => {
    const { name, label, placeholder, value, disabled, maxLength } = h.props;
    const document = draft?.value === value ? draft.document : readDocument(value);
    return h.div.class("group/description relative grid min-w-0").children(
      document && !sourceFocused && !value &&
        h.span.attr("aria-hidden", "true")
          .class("pointer-events-none absolute start-1 top-0 text-base leading-7 text-muted-foreground group-focus-within/description:hidden")
          .children(placeholder),
      document && !sourceFocused
        ? RichTextEditor(h, {
          props: {
            value: document,
            disabled,
            label,
            compact: true,
            maxLength,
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
            maxlength: maxLength?.toString(),
          })
          .prop("value", value)
          .on("focus", Message.SourceFocused())
          .on("blur", Message.SourceBlurred())
          .on("input", ({ value }) => Message.SourceChanged({ value })),
      h.input.attrs({ type: "hidden", name, value }),
    );
  },
});
