import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Form } from "effect/ui/kit";
import { Button } from "@/components/effectcn/button";
import { FormRoot } from "@/components/effectcn/form";
import { descriptionFields } from "@/components/editor/description-fields";
import { ReferenceRequest } from "@/components/editor/reference";
import { NoteQuery, RetryNotes } from "@/services/notes/client";

const Fields = Schema.Record(Schema.String, Schema.String);
const Events = UiSchema.TaggedEnum({
  Save: { fields: Fields }, Changed: { fields: Fields }, ReferenceRequested: ReferenceRequest.fields,
});
const Message = UiSchema.TaggedEnum({
  DraftChanged: { fields: Fields },
  ReferenceRequested: ReferenceRequest.fields,
  Submitted: { fields: Fields },
  Retry: {},
});

export const newNoteForm = <Msg>(h: Html.H<Msg>, options: {
  fields: typeof Fields.Type;
  busy: boolean;
  error?: string | undefined;
  changeField: (name: string, value: string) => Msg;
  requestReference: (request: ReferenceRequest) => Msg;
  submit: (fields: typeof Fields.Type) => Msg;
}) => Form(h, {
  onEmit: { Submitted: ({ fields }) => options.submit(fields) },
  view: (form) => FormRoot(h, form, { class: "max-w-none [--planner-description-height:50dvh]" })
    .attr("aria-label", "New note form")
    .children(
      descriptionFields(h, { ...options, kind: "note" }),
      options.error && h.p.attr("role", "alert").class("text-sm text-destructive").children(options.error),
      h.footer.class("flex justify-end").children(
        Button(h, { props: { type: "submit", disabled: options.busy } }).children(options.busy ? "Saving…" : "Save"),
      ),
    ),
});

export const NoteEditor = Html.component({
  name: "NoteEditor",
  props: Schema.Struct({
    id: Schema.NullOr(Schema.String),
    busy: Schema.Boolean,
    draft: Fields,
  }),
  model: Fields,
  message: Message,
  events: Events,
  restore: false,
  queries: {
    notes: { query: NoteQuery, args: ({ props }) => props.id === null ? undefined : {}, restore: false },
  },
}).make({
  init: () => ({}),
  update: {
    ReferenceRequested: ($, { text, token }) => $.emit(Events.ReferenceRequested({ text, token })),
    DraftChanged: ($, { fields }) => $.props.id === null ? fields : $.emit(Events.Changed({ fields })),
    Submitted: ($, { fields }) => $.props.id === null ? $.emit(Events.Save({ fields })) : $.model,
    Retry: ($) => $.run(RetryNotes.make({})),
  },
  view: (h, draft) => {
    const { id, busy } = h.props;
    const result = h.queries.notes;
    const note = AsyncResult.isSuccess(result) ? result.value.find((note) => note.id === id) : undefined;
    if (id !== null && AsyncResult.isInitial(result)) {
      return h.p.attr("role", "status").children("Loading note…");
    }
    if (id !== null && AsyncResult.isFailure(result)) {
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children("Could not load the note."),
        Button(h, { onPress: Message.Retry() }).children("Try again"),
      );
    }
    if (id !== null && !note) return h.p.attr("role", "status").children("Note not found.");

    const fields = note
      ? { name: note.name, description: note.description, ...h.props.draft }
      : { ...h.props.draft, ...draft };
    const options = {
      fields,
      busy,
      requestReference: Message.ReferenceRequested,
      changeField: (name: string, value: string) =>
        Message.DraftChanged({ fields: note ? { [name]: value } : { ...fields, [name]: value } }),
    };
    if (note) return h.div.class("max-w-none [--planner-description-height:50dvh]")
      .attr("role", "form").attr("aria-label", "Edit note form")
      .children(descriptionFields(h, { ...options, kind: "note", recordId: id }));

    return newNoteForm(h, {
      ...options,
      submit: (fields) => Message.Submitted({ fields }),
    });
  },
});
