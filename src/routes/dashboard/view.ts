import type { Html } from "effect/ui/html";
import {
  goals,
  taskPanel,
  timeGoals,
  type Options,
} from "@/components/records";

export const DashboardView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("grid grid-cols-1 items-start gap-4 min-[68rem]:grid-cols-3")
    .children(
      taskPanel(
        h,
        options.data.tasks.filter((task) => task.date === null),
        options,
      ),
      goals(h, options),
      timeGoals(h, day, now, options),
    );
