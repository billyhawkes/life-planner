import type { Html } from "effect/ui/html";
import { panel } from "@/components/panel";
import { goals, tasks, timeGoals, type Options } from "@/components/records";

export const DashboardView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div.class("planner-panels").children(
    panel(
      h,
      "Inbox",
      tasks(
        h,
        options.data.tasks.filter((task) => task.date === null),
        options,
      ),
    ),
    panel(h, "Personal goals", goals(h, options)),
    panel(h, "Time goals", timeGoals(h, day, now, options)),
  );
