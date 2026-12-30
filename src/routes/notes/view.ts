import { DataTable } from "@krak-stack/registry/data-table/html";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { descriptionPreview } from "@/components/rich-text-description";
import { NoteQuery, RetryNotes } from "@/services/notes/client";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const Message = UiSchema.TaggedEnum({ Open: { id: Schema.String }, Retry: {} });

export const NotesView = Html.component({
  name: "NotesView",
  restore: false,
  model: Schema.Null,
  message: Message,
  events: Events,
  queries: {
    notes: { query: NoteQuery, args: () => ({}), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    Retry: ($) => $.run(RetryNotes.make({})),
  },
  view: (h) => {
    const result = h.queries.notes;
    if (AsyncResult.isFailure(result)) {
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children("Could not load notes."),
        Button(h, { onPress: Message.Retry() }).children("Try again"),
      );
    }
    const notes = AsyncResult.isSuccess(result) ? result.value : [];
    return DataTable(h, {
      props: {
        label: "Notes",
        rowActivation: true,
        status: { loading: AsyncResult.isInitial(result), empty: "No notes yet." },
        features: { search: true, sorting: true, pagination: { mode: "client", pageSizes: [10, 25, 50] } },
        initialState: { sort: [{ id: "name", direction: "asc" }], pageSize: 10 },
        columnDefs: [
          { id: "name", headerName: "Name", type: "text", truncate: true },
          { id: "description", headerName: "Description", type: "text", truncate: true },
        ],
        rowData: notes.map(({ id, name, description }) => ({
          id,
          label: name,
          cells: { name, description: descriptionPreview(description) },
        })),
      },
      onEmit: (event) => event._tag === "RowActivated" ? Message.Open({ id: event.rowId }) : undefined,
    }) as View.Child<typeof Message.Type>;
  },
});
