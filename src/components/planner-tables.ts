import { DataTable, type DataTableColumn } from "@krak-stack/registry/data-table/html";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { statusLabels } from "@/lib/status";
import { taskTypes, type Task } from "@/services/tasks/schema";
import type { Project } from "@/services/timeline/schema";

const statusColumn = { id: "status", headerName: "Status", type: "text" } satisfies DataTableColumn;

const recordTable = <Msg>(
  h: Html.H<Msg>,
  label: string,
  columns: readonly DataTableColumn[],
  rows: readonly { id: string; label: string; cells: Record<string, string | null> }[],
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

export const taskTable = <Msg>(
  h: Html.H<Msg>,
  tasks: readonly Task[],
  projects: readonly Project[],
  loading: boolean,
  open: (id: string) => Msg,
) => {
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  return recordTable(h, "Tasks", [
    { id: "name", headerName: "Task", type: "text", truncate: true },
    statusColumn,
    { id: "type", headerName: "Type", type: "text" },
    { id: "project", headerName: "Project", type: "text", truncate: true },
    { id: "date", headerName: "Scheduled date", type: "date", typeOptions: { timeZone: "UTC", dateStyle: "medium" } },
  ], tasks.map((task) => ({
    id: task.id,
    label: task.title,
    cells: {
      name: task.title,
      status: statusLabels[task.status],
      type: task.type === null ? null : taskTypes[task.type],
      project: task.projectId === null ? null : projectNames.get(task.projectId) ?? null,
      date: task.date === null ? null : `${task.date}T00:00:00Z`,
    },
  })), loading, open);
};

export const projectTable = <Msg>(
  h: Html.H<Msg>,
  projects: readonly Project[],
  loading: boolean,
  open: (id: string) => Msg,
) => recordTable(h, "Projects", [
  { id: "name", headerName: "Project", type: "text", truncate: true },
  statusColumn,
  { id: "notes", headerName: "Notes", type: "text", truncate: true },
], projects.map((project) => ({
  id: project.id,
  label: project.name,
  cells: {
    name: project.name,
    status: project.archived ? "Archived" : statusLabels[project.status],
    notes: project.notes,
  },
})), loading, open);
