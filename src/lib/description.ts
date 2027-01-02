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
