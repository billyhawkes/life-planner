import { DateTime } from "effect";
import { Component, Mount } from "effect/ui";
import { Button } from "effect/ui/kit";
import { panelClass } from "./panel";
import type { Html } from "effect/ui/html";
import {
  blockMinutes,
  dayRange,
  duration,
  weekDays,
} from "@/services/timeline/helpers";
import type { TimeBlock } from "@/services/timeline/schema";
import {
  adjustedTimes,
  timelineStep,
  timelineStepMinutes,
  type EditMode,
} from "@/services/timeline/adjustment";
import { plannerDate, plannerLocalDateTime } from "@/lib/planner-date";
import { Action } from "@/app/editor-state";
import { addRecord, createEditor, dayPlan, type Options } from "./records";
import { timelineBlockSurface, TrackTimelinePointer } from "./timeline-pointer";

const minute = 60_000;
const hour = 60 * minute;
const summaryClass = "text-[0.8rem] text-muted-foreground tabular-nums";
const insetFocusClass = "focus-visible:-outline-offset-2";
const editorTimes = (start: string, end: string | null, timeZone: string) => ({
  startTime: plannerLocalDateTime(Date.parse(start), timeZone),
  endTime: end ? plannerLocalDateTime(Date.parse(end), timeZone) : "",
  originalStartTime: start,
  originalEndTime: end ?? "",
});

const editBlock = (block: TimeBlock, timeZone: string) => ({
  kind: "block" as const,
  id: block.id,
  fields: {
    labelId: block.labelId,
    ...editorTimes(block.startTime, block.endTime, timeZone),
    notes: block.notes,
  },
});

const persist = <Msg>(
  options: Options<Msg>,
  block: TimeBlock,
  mode: EditMode,
  target: number,
  origin: number,
) => {
  if (!block.endTime) return undefined;
  const [start, end] = adjustedTimes(
    Date.parse(block.startTime),
    Date.parse(block.endTime),
    mode,
    target,
    origin,
  );
  return saveRange(options, block, start, end);
};

const saveRange = <Msg>(
  options: Options<Msg>,
  block: TimeBlock,
  nextStart: number,
  nextEnd: number,
) => {
  if (options.busy || !block.endTime) return undefined;
  if (
    nextStart === Date.parse(block.startTime) &&
    nextEnd === Date.parse(block.endTime)
  )
    return undefined;
  return options.act(
    Action.AdjustBlock({
      id: block.id,
      payload: {
        labelId: block.labelId,
        notes: block.notes,
        startTime: new Date(nextStart).toISOString(),
        endTime: new Date(nextEnd).toISOString(),
      },
    }),
  );
};

const total = <Msg>(day: string, now: number, options: Options<Msg>) =>
  `${duration(options.data.blocks.reduce((sum, block) => sum + blockMinutes(block, day, now, options.timeZone), 0))} tracked`;

const trackPointer = <Msg>(options: Options<Msg>) =>
  TrackTimelinePointer({ timeZone: options.timeZone }).pipe(
    Mount.map(({ id, start, end }) => {
      const block = options.data.blocks.find((item) => item.id === id);
      return (block && saveRange(options, block, start, end)) ?? Component.noop;
    }),
  );

const dayGrid = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  visibleDays: readonly string[],
  labelId?: string,
) => {
  const { timeZone } = options;
  const { start, end } = dayRange(day, timeZone);
  const height = (end - start) / hour;
  const weekly = visibleDays.length > 1;
  const clock = (time: number) =>
    plannerLocalDateTime(time, timeZone).slice(11);
  const position = (time: number) => ((time - start) / (end - start)) * 100;
  const marker = now >= start && now < end;
  const keyboard = (
    block: TimeBlock,
    mode: EditMode,
    event: Html.KeyPayload,
  ) => {
    if (!block.endTime || (mode === "move" && !event.alt)) return undefined;
    const timestamp = Date.parse(
      mode === "end" ? block.endTime : block.startTime,
    );
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      return persist(
        options,
        block,
        mode,
        timestamp + (event.key === "ArrowUp" ? -timelineStep : timelineStep),
        start,
      );
    }
    if (
      mode !== "move" ||
      (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
    )
      return undefined;
    const offset = event.key === "ArrowLeft" ? -1 : 1;
    const targetDay = visibleDays[visibleDays.indexOf(day) + offset];
    if (!targetDay) return undefined;
    const target = DateTime.add(
      DateTime.makeZonedUnsafe(timestamp, { timeZone }),
      {
        days: offset,
      },
    );
    return persist(
      options,
      block,
      mode,
      target.epochMilliseconds,
      dayRange(targetDay, timeZone).start,
    );
  };
  const labels = options.data.labels;
  const selected =
    labels.find((label) => label.id === labelId && !label.archived) ??
    labels.find((label) => !label.archived);
  return h.section
    .key(day)
    .class(
      "relative h-[calc(var(--timeline-hours)*2.65rem)] border-s border-b",
      weekly ? "ms-[2.45rem]" : "ms-12",
    )
    .attrs({
      "aria-label": `Daily time grid for ${day}`,
      "data-timeline-day": day,
      style: `--timeline-hours:${height}`,
    })
    .children(
      Array.from({ length: Math.ceil((end - start) / hour) }, (_, index) => {
        const time = start + index * hour;
        const slot = createEditor("block", day, selected?.id);
        return h.div
          .key(`slot-${time}`)
          .class(
            "absolute inset-x-0 top-[var(--slot-start)] h-[var(--slot-height)] border-t",
          )
          .attr(
            "style",
            `--slot-start:${position(time)}%;--slot-height:${Math.min(position(time + hour), 100) - position(time)}%`,
          )
          .children(
            h.span
              .class(
                "absolute top-[0.15rem] text-[0.7rem] text-muted-foreground tabular-nums",
                weekly ? "start-[-2.35rem]" : "left-[-2.9rem]",
              )
              .attr("aria-hidden", "true")
              .children(clock(time)),
            selected &&
              Button(h, {
                props: { disabled: options.busy },
                onPress: options.edit({
                  ...slot,
                  fields: {
                    ...slot.fields,
                    ...editorTimes(
                      new Date(time).toISOString(),
                      new Date(Math.min(time + hour, end)).toISOString(),
                      timeZone,
                    ),
                  },
                }),
              })
                .class(
                  insetFocusClass,
                  "size-full cursor-pointer px-2 text-start text-xs text-transparent hover:bg-muted hover:text-muted-foreground focus-visible:bg-muted focus-visible:text-muted-foreground [@media(hover:none)]:text-muted-foreground",
                )
                .attr("aria-label", `Add time at ${clock(time)} on ${day}`)
                .children("+ Add time"),
          );
      }),
      options.data.blocks.flatMap((block) => {
        const from = Date.parse(block.startTime);
        const until = block.endTime ? Date.parse(block.endTime) : now;
        if (from >= end || until <= start) return [];
        const top = position(Math.max(from, start));
        const bottom = position(Math.min(until, end));
        const label = labels.find(({ id }) => id === block.labelId);
        const name = label?.name ?? "Time block";
        const color =
          label && /^#[0-9a-f]{6}$/i.test(label.color)
            ? label.color
            : "#327b68";
        const range = `${clock(from)} – ${block.endTime ? clock(until) : "now"}`;
        const running = block.endTime === null;
        const length = duration(blockMinutes(block, day, now, timeZone));
        const detail = `${range}, ${length}${running ? ", running" : ""}`;
        const edit = Button(h, {
          props: { disabled: options.busy },
          onPress: options.edit(editBlock(block, timeZone)),
        })
          .class(
            insetFocusClass,
            "size-full cursor-pointer overflow-hidden rounded-[inherit] px-[0.4rem] py-[0.15rem] text-start data-[time-drag]:touch-none data-[time-drag]:cursor-grab",
            running ? "block ps-3" : "flex flex-col items-stretch",
          )
          .attr("aria-label", `Edit ${block.notes || name}: ${detail}`)
          .children(
            h.strong
              .class("block shrink-0 truncate text-xs leading-3")
              .children(block.notes || name),
            !running &&
              h.small
                .class(
                  "flex shrink-0 flex-wrap gap-x-1 text-[11px] leading-3 wrap-anywhere text-muted-foreground",
                )
                .children(
                  h.span.class("whitespace-nowrap").children(range),
                  h.span.class("whitespace-nowrap").children(length),
                  block.notes && h.span.class("min-w-0").children(name),
                ),
          );
        const completed = block.endTime !== null && !options.busy;
        const handle = (mode: "start" | "end") =>
          h.button
            .class(
              insetFocusClass,
              "absolute end-1 h-2 w-7 touch-none cursor-ns-resize rounded-xs bg-[color-mix(in_srgb,var(--block-color)_55%,var(--card))] [@media(hover:none)]:h-3 [@media(hover:none)]:w-10",
              mode === "start" ? "top-0" : "bottom-0",
            )
            .attrs({
              type: "button",
              "data-time-drag": mode,
              "aria-label": `Adjust block ${mode} time: ${block.notes || name}`,
              title: `Drag or use the up and down arrow keys to resize by ${timelineStepMinutes} minutes`,
            })
            .on("keydown", (event) => keyboard(block, mode, event), {
              preventDefault: true,
            });
        return [
          h.div
            .key(block.id)
            .class(
              timelineBlockSurface,
              "top-[var(--block-start)] h-[var(--block-height)] select-none data-[time-dragging]:opacity-30 data-[time-dragging=pending]:invisible",
              running
                ? "z-3 min-h-6 before:pointer-events-none before:absolute before:inset-y-1 before:start-1 before:w-[3px] before:rounded-full before:bg-[color:var(--block-color)] before:content-['']"
                : "z-1 min-h-5 border-s-4 border-s-[color:var(--block-color)] hover:z-4 focus-within:z-4",
            )
            .attrs({
              style: `--block-start:${top}%;--block-height:${bottom - top}%;--block-color:${color}`,
              "data-time-block": block.id,
              "data-time-start": running ? undefined : String(from),
              "data-time-end": running ? undefined : String(until),
              title: `${name}: ${detail}${block.notes ? ` — ${block.notes}` : ""}`,
            })
            .children(
              completed
                ? edit
                    .attr("data-time-drag", "move")
                    .on("keydown", (event) => keyboard(block, "move", event), {
                      preventDefault: true,
                    })
                : edit,
              completed && from >= start && handle("start"),
              completed && until <= end && handle("end"),
            ),
        ];
      }),
      marker &&
        h.div
          .class(
            "pointer-events-none absolute inset-x-0 z-2 h-px bg-destructive",
          )
          .attrs({
            style: `top:${position(now)}%`,
            "aria-label": `Current time ${clock(now)}`,
          })
          .children(
            h.span
              .class(
                "absolute end-0 -translate-y-full bg-card px-1 text-[0.7rem] text-destructive",
              )
              .children(clock(now)),
          ),
    );
};

const addTime = <Msg>(h: Html.H<Msg>, date: string, options: Options<Msg>) => {
  const label = options.data.labels.find((label) => !label.archived);
  return addRecord(
    h,
    options,
    createEditor("block", date, label?.id),
    "Add time",
    { unavailable: !label },
  ).attr("title", label ? undefined : "Add a time goal before logging time.");
};

export const dayTimeline = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  labelId?: string,
) =>
  h.section
    .class(panelClass)
    .attr("data-size", "sm")
    .attr("data-timeline-busy", options.busy ? "" : undefined)
    .onMount(trackPointer(options))
    .children(
      h.header
        .class("flex items-center justify-between gap-2 px-4")
        .children(
          h.div.children(
            h.h2.class("font-semibold").children("Daily timeline"),
            h.p
              .class("text-sm text-muted-foreground tabular-nums")
              .children(total(day, now, options)),
          ),
          addTime(h, day, options),
        ),
      h.section
        .class("px-4")
        .children(dayGrid(h, day, now, options, [day], labelId)),
    );

export const weekTimeline = <Msg>(
  h: Html.H<Msg>,
  week: string,
  now: number,
  options: Options<Msg>,
) => {
  const dates = weekDays(week);
  const today = plannerDate(now, options.timeZone);
  const plans = new Map(options.data.days.map((plan) => [plan.date, plan]));
  return h.section.class("grid min-w-0 gap-2").children(
    h.div
      .class("flex flex-wrap items-center justify-between gap-2")
      .children(
        h.p
          .attr("id", "week-timeline-help")
          .class("text-xs text-muted-foreground")
          .children(
            "Select an hour to add time. Drag a finished block or use Alt + arrow keys to move it.",
          ),
        addTime(h, dates.includes(today) ? today : week, options),
      ),
    h.section
      .class(
        insetFocusClass,
        "overflow-x-auto overscroll-x-contain rounded-lg border bg-card",
      )
      .attr("tabindex", "0")
      .attr("aria-label", "Weekly timeline columns")
      .attr("aria-describedby", "week-timeline-help")
      .attr("data-timeline-busy", options.busy ? "" : undefined)
      .onMount(trackPointer(options))
      .children(
        h.div
          .class(
            "grid grid-cols-[repeat(7,minmax(10.5rem,1fr))] grid-rows-[auto_1fr]",
          )
          .children(
            dates.map((day) => {
              const plan = plans.get(day);
              const date = new Date(`${day}T12:00`);
              return h.section
                .key(day)
                .class(
                  "row-span-2 grid min-w-0 grid-rows-subgrid border-e last:border-e-0",
                )
                .attr("data-day", day)
                .children(
                  h.div.class("flex flex-col border-b bg-card").children(
                    h.header
                      .class(
                        "min-h-13 border-b px-2.5 py-2",
                        day === today
                          ? "bg-accent text-accent-foreground shadow-[inset_0_2px_var(--primary)]"
                          : "bg-muted",
                      )
                      .children(
                        h.time
                          .class("grid leading-[1.2]")
                          .attrs({
                            datetime: day,
                            "aria-current": day === today ? "date" : undefined,
                          })
                          .children(
                            h.strong.children(
                              date.toLocaleDateString("en", {
                                weekday: "long",
                              }),
                            ),
                            h.span
                              .class("text-[0.725rem] text-muted-foreground")
                              .children(
                                date.toLocaleDateString("en", {
                                  month: "short",
                                  day: "numeric",
                                }),
                              ),
                          ),
                      ),
                    plan && dayPlan(h, plan, options, "week"),
                    h.p
                      .class(summaryClass, "mt-auto bg-muted px-2.5 py-1")
                      .children(total(day, now, options)),
                  ),
                  dayGrid(h, day, now, options, dates),
                );
            }),
          ),
      ),
  );
};
