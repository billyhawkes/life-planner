import type { DataTableColumn } from "@krak-stack/registry/data-table/html";
import { recordTable, statusColumn } from "@/components/record-table";
import { projectIcon } from "@/services/timeline/client/components/project-table";
import { statusLabels } from "@/lib/status";
import type { Html } from "effect/ui/html";
import { TaskType, taskTypes, type Task } from "@/services/tasks/schema";
import type { Project } from "@/services/timeline/schema";
import { taskTypeIcons } from "@/components/record-icon";
import { resourceColumn } from "@/components/resource-column";

const typeVariants = { feature: "info", bug: "destructive", chore: "muted", improvement: "success" } as const;
const typeColumn = {
  id: "type", headerName: "Type", type: "text", display: "badge",
  typeOptions: {
    options: TaskType.literals.map((type) => ({
      value: taskTypes[type], icon: taskTypeIcons[type], variant: typeVariants[type],
    })),
  },
} satisfies DataTableColumn;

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
