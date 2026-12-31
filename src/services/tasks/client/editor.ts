import { Schema } from "effect";
import type { Editor } from "@/lib/editor";
import { noTaskType, TaskUpdate, type Task } from "@/services/tasks/schema";

export const taskEditor = (task: Task) => ({
  kind: "task" as const,
  id: task.id,
  fields: {
    title: task.title,
    date: task.date ?? "",
    notes: task.notes,
    projectId: task.projectId ?? "",
    status: task.status,
    type: task.type ?? noTaskType,
  },
});

export const decodeTaskChanges = ({ title, notes, date, projectId, status, type }: Editor["fields"]) =>
  Schema.decodeUnknownOption(TaskUpdate)({
    ...(title === undefined ? {} : { title: title.trim() }),
    ...(notes === undefined ? {} : { notes }),
    ...(date === undefined ? {} : { date: date || null }),
    ...(projectId === undefined ? {} : { projectId: !projectId || projectId === "no-project" ? null : projectId }),
    ...(status === undefined ? {} : { status }),
    ...(type === undefined ? {} : { type: type === noTaskType ? null : type }),
  });
