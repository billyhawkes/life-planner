import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { projects, taskPanel, type Options } from "@/components/records";

export const DashboardView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  fallback: { inbox: View.Content<Msg> | undefined; projects: View.Content<Msg> | undefined },
) =>
  h.div
    .class("grid grid-cols-1 items-start gap-4 min-[68rem]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]")
    .children(
      fallback.inbox ?? taskPanel(
        h,
        options.data.tasks.filter((task) => task.date === null && task.projectId === null),
        options,
      ),
      fallback.projects ?? projects(h, day, now, options),
    );
