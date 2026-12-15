import type { Html } from "effect/ui/html";
import { projects, type Options } from "@/components/records";
import { weekTimeline } from "@/components/timeline";

export const WeekView = <Msg>(
  h: Html.H<Msg>,
  week: string,
  now: number,
  options: Options<Msg>,
) =>
  h.div
    .class("grid min-w-0 gap-4")
    .children(
      projects(h, week, now, options),
      weekTimeline(h, week, now, options),
    );
