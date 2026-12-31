import type { Html } from "effect/ui/html";
import type { Options } from "@/components/records";
import { weekTimeline } from "@/services/timeline/client/components/timeline";

export const WeekView = <Msg>(
  h: Html.H<Msg>,
  week: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("grid min-w-0 gap-4")
    .children(weekTimeline(h, week, now, options));
