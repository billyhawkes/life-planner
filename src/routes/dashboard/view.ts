import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { projects } from "@/services/projects/client/components/project-panel";
import { inProgressTaskPanel, taskPanel } from "@/services/tasks/client/components/task-panel";
import type { Options } from "@/components/records";

export const DashboardView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  sections: {
    tasksReady: boolean;
    inbox: View.Content<Msg> | undefined;
    projects: View.Content<Msg> | undefined;
    notes: View.Content<Msg>;
  },
) =>
  h.div
    .class("grid grid-cols-1 items-start gap-4 min-[68rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")
    .children(
      h.div.class("grid min-w-0 gap-4").children(
        sections.inbox ?? taskPanel(
          h,
          options.data.tasks.filter((task) => task.date === null && task.projectId === null),
          options,
        ),
        inProgressTaskPanel(h, options),
      ),
      h.div.class("grid min-w-0 gap-4").children(
        sections.projects ?? projects(h, day, now, options, sections.tasksReady),
        sections.notes,
      ),
    );
