import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { taskPanel } from "@/services/tasks/client/components/task-panel";
import type { Options } from "@/components/records";
import type { Project } from "@/services/projects/schema";

export const ProjectView = <Msg, R>(
  h: Html.H<Msg>,
  project: Project,
  options: Options<Msg>,
  details: View.Content<Msg, R>,
  tasksFallback?: View.Content<Msg>,
) =>
  h.div.key(project.id).class("mx-auto grid w-full min-w-0 max-w-6xl gap-6").children(
    details,
    tasksFallback ?? taskPanel(
      h,
      options.data.tasks.filter((task) => task.projectId === project.id),
      options,
      { projectId: project.id, archived: project.archived },
    ),
  );
