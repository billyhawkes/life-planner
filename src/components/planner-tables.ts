import { DataTable, type DataTableCellValue, type DataTableColumn } from "@krak-stack/registry/data-table/html";
import { FolderOpen } from "@krak-stack/registry/lucide-effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Status, statusLabels } from "@/lib/status";
import { TaskType, taskTypes, type Task } from "@/services/tasks/schema";
import type { Project } from "@/services/timeline/schema";
import { localLucideIcon, taskTypeIcons } from "./record-icon";
import { resourceColumn } from "./resource-column";
import { descriptionPreview } from "./rich-text-description";
import { statusStyles } from "./status-select";

const statusVariants = { todo: "outline", "in-progress": "info", done: "success" } as const;
const archivedLabel = "Archived";
const statusColumn = {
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

const typeVariants = { feature: "info", bug: "destructive", chore: "muted", improvement: "success" } as const;
const typeColumn = {
  id: "type", headerName: "Type", type: "text", display: "badge",
  typeOptions: {
    options: TaskType.literals.map((type) => ({
      value: taskTypes[type], icon: taskTypeIcons[type], variant: typeVariants[type],
    })),
  },
} satisfies DataTableColumn;

const projectIcon = (project: Project) => localLucideIcon(project.icon) ?? FolderOpen;

const recordTable = <Msg>(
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

export const taskTable = <Msg>(
  h: Html.H<Msg>,
  tasks: readonly Task[],
  projects: readonly Project[],
  loading: boolean,
  open: (id: string) => Msg,
) => {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const rows = tasks.map((task) => ({
    task,
    project: task.projectId === null ? undefined : projectsById.get(task.projectId),
  }));
  return recordTable(h, "Tasks", [
    { id: "name", headerName: "Task", type: "text", truncate: true },
    statusColumn,
    typeColumn,
    resourceColumn("project", "Project", rows.flatMap(({ task, project }) => project ? [[task.id, projectIcon(project)]] : [])),
    { id: "date", headerName: "Scheduled date", type: "date", typeOptions: { timeZone: "UTC", dateStyle: "medium" } },
  ], rows.map(({ task, project }) => ({
    id: task.id,
    label: task.title,
    cells: {
      name: task.title,
      status: statusLabels[task.status],
      type: task.type === null ? null : taskTypes[task.type],
      project: project ? { label: project.name } : null,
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
  resourceColumn("name", "Project", projects.map((project) => [project.id, projectIcon(project)])),
  statusColumn,
  { id: "notes", headerName: "Notes", type: "text", truncate: true },
], projects.map((project) => ({
  id: project.id,
  label: project.name,
  cells: {
    name: { label: project.name },
    status: project.archived ? archivedLabel : statusLabels[project.status],
    notes: descriptionPreview(project.notes),
  },
})), loading, open);
