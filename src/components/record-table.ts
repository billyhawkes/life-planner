import { DataTable, type DataTableCellValue, type DataTableColumn } from "@krak-stack/registry/data-table/html";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Status, statusLabels } from "@/lib/status";
import { statusStyles } from "./status-select";

const statusVariants = { todo: "outline", "in-progress": "info", done: "success" } as const;
export const archivedLabel = "Archived";
export const statusColumn = {
  id: "status", headerName: "Status", type: "text", display: "badge",
  typeOptions: {
    options: [
      ...Status.literals.map((status) => ({
        value: statusLabels[status], icon: statusStyles[status].icon, variant: statusVariants[status],
      })),
      { value: archivedLabel, variant: "muted" },
    ],
  },
} satisfies DataTableColumn;

export const recordTable = <Msg>(
  h: Html.H<Msg>,
  label: string,
  columns: readonly DataTableColumn[],
  rows: readonly { id: string; label: string; cells: Record<string, DataTableCellValue> }[],
  loading: boolean,
  open: (id: string) => Msg,
) => DataTable(h, {
  props: {
    label,
    columnDefs: columns,
    rowData: rows,
    rowActivation: true,
    status: { loading, empty: `No ${label.toLowerCase()} yet.` },
    features: { search: true, sorting: true, pagination: { mode: "client", pageSizes: [10, 25, 50] } },
    initialState: { sort: [{ id: "name", direction: "asc" }], pageSize: 10 },
  },
  onEmit: (event) => event._tag === "RowActivated" ? open(event.rowId) : undefined,
}) as View.Child<Msg>;
