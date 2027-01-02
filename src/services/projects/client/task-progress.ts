import type { Task } from "@/services/tasks/schema";

export const projectTaskProgress = (tasks: readonly Pick<Task, "projectId" | "status">[]) => {
  const counts = new Map<string, { total: number; open: number }>();
  for (const { projectId, status } of tasks) {
    if (projectId === null) continue;
    const count = counts.get(projectId) ?? { total: 0, open: 0 };
    count.total++;
    if (status !== "done") count.open++;
    counts.set(projectId, count);
  }
  return (id: string) => counts.get(id) ?? { total: 0, open: 0 };
};
