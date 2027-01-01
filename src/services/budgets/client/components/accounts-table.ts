import { DataTable } from "@krak-stack/registry/data-table/html";
import { Info, Landmark, Pencil } from "@krak-stack/registry/lucide-effect";
import { Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { resourceColumn } from "@/components/resource-column";
import { BudgetAccount, BudgetAccountUrl } from "@/services/budgets/schema";

const Events = UiSchema.TaggedEnum({
  Details: { id: Schema.String },
  Edit: { account: BudgetAccount },
});
const Message = UiSchema.TaggedEnum({ Action: { event: Events } });

const isAccountUrl = Schema.is(BudgetAccountUrl);

export const AccountsTable = Html.component({
  name: "BudgetAccountsTable",
  restore: false,
  props: Schema.Struct({
    rows: Schema.Array(BudgetAccount),
    loading: Schema.Boolean,
    error: Schema.optionalKey(Schema.String),
  }),
  events: Events,
  message: Message,
  model: Schema.Null,
}).make({
  init: () => null,
  update: { Action: ($, { event }) => $.emit(event) },
  view: (h) =>
    DataTable(h, {
      props: {
        label: "Accounts",
        status: { loading: h.props.loading, error: h.props.error, empty: "No accounts yet. Choose Search or create → New account." },
        features: { search: true, sorting: true, pagination: { mode: "client", pageSizes: [10, 25, 50] } },
        initialState: { sort: [{ id: "name", direction: "asc" }], pageSize: 10 },
        columnDefs: [
          resourceColumn("name", "Name", h.props.rows.map(({ id }) => [id, Landmark])),
          { id: "notes", headerName: "Notes", type: "text", truncate: true },
          {
            id: "url",
            headerName: "URL",
            type: "text",
            truncate: true,
            cellRenderer: (h, { value }) =>
              isAccountUrl(value)
                ? h.a
                    .class("block truncate text-primary underline underline-offset-2")
                    .attrs({ href: value, title: value, target: "_blank", rel: "noopener noreferrer" })
                    .children(value)
                : undefined,
          },
        ],
        rowData: h.props.rows.map(({ id, name, notes, url, logoAssetId }) => ({
          id, label: name,
          cells: {
            name: { label: name, imageSrc: logoAssetId ? `/api/assets/${logoAssetId}/file` : null },
            notes,
            url,
          },
          actions: [{ id: "details", name: "View details", icon: Info }, { id: "edit", name: "Edit", icon: Pencil }],
        })),
      },
      onEmit: (event) => {
        if (event._tag !== "RowActionRequested") return;
        if (event.actionId === "details") return Message.Action({ event: Events.Details({ id: event.rowId }) });
        const account = h.props.rows.find(({ id }) => id === event.rowId);
        if (account && event.actionId === "edit") return Message.Action({ event: Events.Edit({ account }) });
      },
    }) as View.Child<typeof Message.Type>,
});
