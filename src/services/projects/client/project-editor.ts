import { Schema } from "effect";
import type { Editor } from "@/lib/editor";
import { ProjectUpdate, type Project } from "@/services/projects/schema";

export const projectEditor = (project: Project): Editor => ({
  kind: "project",
  id: project.id,
  fields: {
    name: project.name,
    status: project.status,
    icon: project.icon,
    notes: project.notes,
    color: project.color,
    goalType: project.goalType,
    goalMinutes: String(project.goalMinutes),
    weeklyGoalMinutes: String(project.weeklyGoalMinutes),
  },
});

export const isProjectDetail = (field: string) => field === "name" || field === "notes" || field === "status";

export const decodeProjectChanges = ({ name, notes, status }: Editor["fields"]) =>
  Schema.decodeUnknownOption(ProjectUpdate)({
    ...(name === undefined ? {} : { name: name.trim() }),
    ...(notes === undefined ? {} : { notes }),
    ...(status === undefined ? {} : { status }),
  });
