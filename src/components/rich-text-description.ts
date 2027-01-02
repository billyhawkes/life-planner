import { RichTextEditor } from "@krak-stack/registry/rich-text-editor/html";
import { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { decodeDescription, emptyDescription, encodeDescription } from "@/lib/description";
import { navigation, referencePicker, taskCapture } from "./editor/description-extension";
import { referenceLabel } from "./editor/reference";

const editors = { create: taskCapture, pick: referencePicker, basic: navigation };

// Avoid rebuilding the editor schema for every row in a record list.
const previewText = (node: RichTextDocument): string => {
  const label = referenceLabel(node);
  if (label) return label;
  if (node.type === "hardBreak") return "\n";
  if (node.text !== undefined) return node.text;
  const inline = node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock";
  return node.content?.map(previewText).join(inline ? "" : "\n") ?? "";
};

export const descriptionPreview = (value: string) => value ? previewText(decodeDescription(value)) : "";

const Message = UiSchema.TaggedEnum({
  ValueChanged: {},
  DocumentChanged: { document: RichTextDocument },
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
    document: RichTextDocument,
    pendingValues: Schema.Array(Schema.String),
  }),
  message: Message,
  events: Events,
  restore: false,
}).make({
  init: ({ props }) => {
    const value = props.value || emptyDescription;
    return { value, document: decodeDescription(value), pendingValues: [] };
  },
  onPropsChange: (props, previous) => props.value !== previous.value ? Message.ValueChanged() : undefined,
  update: {
    ValueChanged: ($) => {
      const value = $.props.value || emptyDescription;
      const acknowledged = $.model.pendingValues.lastIndexOf(value);
      if (acknowledged >= 0) return $.evolve({ pendingValues: $.model.pendingValues.slice(acknowledged + 1) });
      return $.evolve({ value, document: decodeDescription(value), pendingValues: [] });
    },
    DocumentChanged: ($, { document }) => {
      const value = encodeDescription(document);
      if (value === $.model.value) return $.model;
      // Echoing intermediate documents back into Tiptap would reset the caret.
      return $.evolve({ value, pendingValues: [...$.model.pendingValues, value] }).emit(Events.Changed({ value }));
    },
  },
  view: (h, { value, document }) => {
    const { name, label, placeholder, disabled } = h.props;
    return h.div.class("group/description relative grid min-w-0").children(
      value === emptyDescription &&
        h.span.attr("aria-hidden", "true")
          .class("pointer-events-none absolute start-1 top-0 text-base leading-7 text-muted-foreground group-focus-within/description:hidden")
          .children(placeholder),
      RichTextEditor(h, {
        ...editors[h.props.references ?? "basic"],
        props: {
          value: document,
          disabled,
          label,
          compact: true,
          className: "border-0! bg-transparent! ring-0! " +
            "[&_.tiptap]:min-h-[var(--planner-description-height,9rem)]! [&_.tiptap]:px-1! [&_.tiptap]:pt-0!",
        },
        onEmit: { Changed: ({ value }) => Message.DocumentChanged({ document: value }) },
      }),
      h.input.attrs({ type: "hidden", name, value }),
    );
  },
});
