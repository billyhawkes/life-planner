import { FolderOpen } from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import type { Project } from "@/services/projects/schema";
import { localLucideIcon } from "@/components/record-icon";
import { resourceColumn } from "@/components/resource-column";
import { descriptionPreview } from "@/components/rich-text-description";
import { statusLabels } from "@/lib/status";
import { archivedLabel, recordTable, statusColumn } from "@/components/record-table";

export const projectIcon = (project: Project) => localLucideIcon(project.icon) ?? FolderOpen;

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
