import type { Html } from "effect/ui/html";
import { panel } from "@/components/panel";
import { timeGoals, type Options } from "@/components/records";
import { weekTimeline } from "@/components/timeline";
import { weekLinks } from "@/router";

export const WeekView = <Msg>(
  h: Html.H<Msg>,
  week: string,
  selectedDay: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("item-group")
    .children(
      weekTimeline(
        h,
        week,
        now,
        options,
        weekLinks(week),
        options.data.labels[0]?.id,
      ),
      panel(h, "Time goals", timeGoals(h, selectedDay, now, options)),
    );
