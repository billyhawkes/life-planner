import { Schema } from "effect";
import { Description, emptyDescription } from "@/lib/description";

export const NotePayload = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(200)),
  description: Description,
}).annotate({ identifier: "NotePayload" });

export const NoteIdParams = Schema.Struct({ id: Schema.NonEmptyString }).annotate({
  identifier: "NoteIdParams",
});

export const Note = Schema.Struct({
  ...NoteIdParams.fields,
  ...NotePayload.fields,
}).annotate({ identifier: "Note" });
export type Note = typeof Note.Type;

export const NoteUpdate = Schema.Struct({
  name: Schema.optional(NotePayload.fields.name),
  description: Schema.optional(NotePayload.fields.description),
}).annotate({ identifier: "NoteUpdate" });

export const UpdateNoteRequest = Schema.Struct({
  ...NoteIdParams.fields,
  payload: NoteUpdate,
}).annotate({ identifier: "UpdateNoteRequest" });

export const decodeNoteForm = (fields: Record<string, string>) =>
  Schema.decodeEffect(NotePayload)({
    name: fields.name?.trim(),
    description: fields.description || emptyDescription,
  });
