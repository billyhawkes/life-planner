import { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { Option, Schema } from "effect";

const document = Schema.fromJsonString(RichTextDocument);
export const encodeDescription = Schema.encodeSync(document);
export const decodeDescription = Schema.decodeSync(document);
const parse = Schema.decodeOption(document);

export const Description = Schema.String.check(
  Schema.makeFilter((value) => Option.isSome(parse(value))),
).annotate({ description: "A JSON-encoded Tiptap document" });

export const emptyDescription = encodeDescription({ type: "doc", content: [{ type: "paragraph" }] });

export const referenceNodeName = "plannerReference";
export const Reference = Schema.Struct({
  kind: Schema.Literals(["task", "note", "project"]),
  id: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
}).annotate({ identifier: "PlannerReference" });
export type Reference = typeof Reference.Type;

// Preview stored documents without constructing an editor schema for each row.
const previewText = (node: RichTextDocument): string => {
  if (node.type === referenceNodeName && Schema.is(Reference)(node.attrs)) return node.attrs.label;
  if (node.type === "hardBreak") return "\n";
  if (node.text !== undefined) return node.text;
  const inline = node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock";
  return node.content?.map(previewText).join(inline ? "" : "\n") ?? "";
};

export const descriptionPreview = (value: string) => value ? previewText(decodeDescription(value)) : "";
