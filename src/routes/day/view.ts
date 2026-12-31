import type { Html } from "effect/ui/html";
import { todayPlan } from "@/components/day-plan";
import type { Options } from "@/components/records";
import { dayTimeline } from "@/services/timeline/client/components/timeline";

export const DayView = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class(
      "grid grid-cols-1 items-start gap-4 min-[68rem]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]",
    )
    .children(
      todayPlan(h, day, options),
      dayTimeline(h, day, now, options, options.data.projects[0]?.id),
    );
