import type { Html } from "effect/ui/html";
import { todayPlans, type Options } from "@/components/records";
import { dayTimeline } from "@/components/timeline";

export const TodayView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("planner-today")
    .children(
      todayPlans(h, options.data.days, options),
      dayTimeline(h, day, now, options, options.data.labels[0]?.id),
    );
