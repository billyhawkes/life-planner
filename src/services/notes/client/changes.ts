import { Schema } from "effect";
import type { Editor } from "@/lib/editor";
import { NoteUpdate } from "@/services/notes/schema";

export const decodeNoteChanges = (fields: Editor["fields"]) =>
  Schema.decodeOption(NoteUpdate)({
    name: fields.name?.trim(),
    description: fields.description,
  });
