import type { Html } from "effect/ui/html";
import { taskPanel, type Options } from "@/components/records";
import type { Project } from "@/services/timeline/schema";

export const ProjectView = <Msg>(
  h: Html.H<Msg>,
  project: Project | undefined,
  options: Options<Msg>,
) =>
  h.div.class("grid min-w-0 gap-4").children(
    project
      ? taskPanel(
          h,
          options.data.tasks.filter((task) => task.projectId === project.id),
          options,
          { projectId: project.id, archived: project.archived },
        )
      : h.p.class("text-muted-foreground").children("Project not found."),
  );
