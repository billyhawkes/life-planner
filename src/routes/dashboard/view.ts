import type { Html } from "effect/ui/html";
import { projects, taskPanel, type Options } from "@/components/records";

export const DashboardView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("grid grid-cols-1 items-start gap-4 min-[68rem]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]")
    .children(
      taskPanel(
        h,
        options.data.tasks.filter((task) => task.date === null),
        options,
      ),
      projects(h, day, now, options),
    );
