import { Component, Mount } from "@effect/ui";
import { Button } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import {
  blockMinutes,
  dayRange,
  duration,
  weekDays,
  type TimelineWindow,
} from "@/services/timeline/helpers";
import type { TimeBlock } from "@/services/timeline/schema";
import {
  adjustedTimes,
  timelineStep,
  type EditMode,
} from "@/services/timeline/adjustment";
import { dateKey, localDateTime } from "@/services/workouts/helpers";
import { Action } from "./data";
import { CreateMenu, createEditor, dayPlan, type Options } from "./records";
import { TrackTimelineTouch } from "./timeline-touch";

const minute = 60_000;
const hour = 60 * minute;
const dragType = "application/x-life-planner-block";
const fullDay = { startHour: 0, endHour: 24 };
const clock = (time: number) =>
  new Date(time).toLocaleTimeString("en", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const atHour = (day: string, hour: number) => {
  const date = new Date(`${day}T00:00:00`);
  date.setHours(hour);
  return date.getTime();
};

const editBlock = (block: TimeBlock) => ({
  kind: "block" as const,
  id: block.id,
  fields: {
    labelId: block.labelId,
    startTime: localDateTime(new Date(block.startTime)),
    endTime: block.endTime ? localDateTime(new Date(block.endTime)) : "",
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
  if (options.busy || !block.endTime) return undefined;
  const start = Date.parse(block.startTime);
  const end = Date.parse(block.endTime);
  const [nextStart, nextEnd] = adjustedTimes(start, end, mode, target, origin);
  if (nextStart === start && nextEnd === end) return undefined;
  return options.act(
    Action.Save({
      editor: {
        ...editBlock(block),
        fields: {
          labelId: block.labelId,
          notes: block.notes,
          startTime: new Date(nextStart).toISOString(),
          endTime: new Date(nextEnd).toISOString(),
        },
      },
    }),
  );
};

const total = (day: string, now: number, blocks: readonly TimeBlock[]) =>
  `${duration(blocks.reduce((sum, block) => sum + blockMinutes(block, day, now), 0))} tracked`;

const trackTouch = <Msg>(
  options: Options<Msg>,
  visibleDays: readonly string[],
) =>
  TrackTimelineTouch().pipe(
    Mount.map(({ id, mode, day, y, height, offset }) => {
      const block = options.data.blocks.find((item) => item.id === id);
      if (!block || !visibleDays.includes(day)) return Component.noop;
      const { start, end } = dayRange(day);
      const target = start + ((y - offset) / height) * (end - start);
      return (
        persist(
          options,
          block,
          mode,
          Math.max(
            start,
            Math.min(end - (mode === "move" ? timelineStep : 0), target),
          ),
          start,
        ) ?? Component.noop
      );
    }),
  );

const dragPayload = (block: TimeBlock, mode: EditMode, day: string) => ({
  [dragType]: `${block.id}:${mode}:${day}`,
});

const dayGrid = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  window: TimelineWindow,
  visibleDays: readonly string[],
  labelId?: string,
) => {
  const dayStart = dayRange(day).start;
  const start = atHour(day, window.startHour);
  const end = atHour(day, window.endHour);
  const height = window.endHour - window.startHour;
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
        dayStart,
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
    const target = new Date(timestamp);
    target.setDate(target.getDate() + offset);
    return persist(
      options,
      block,
      mode,
      target.getTime(),
      dayRange(targetDay).start,
    );
  };
  const drop = ({ data, y, height }: Html.DropPayload) => {
    const [id, mode, sourceDay] = (data[dragType] ?? "").split(":");
    const block = options.data.blocks.find((item) => item.id === id);
    if (
      !block ||
      height <= 0 ||
      (mode !== "move" && mode !== "start" && mode !== "end")
    )
      return undefined;
    if (sourceDay !== day && mode !== "move") return undefined;
    // The height is the grid's box, not the row or block under the pointer.
    const target = Math.max(
      start,
      Math.min(
        end - (mode === "move" ? timelineStep : 0),
        start + (y / height) * (end - start),
      ),
    );
    return persist(options, block, mode, target, dayStart);
  };
  const labels = options.data.labels;
  const selected = labels.find(({ id }) => id === labelId) ?? labels[0];
  return h.section
    .key(day)
    .class("timeline-grid")
    .attrs({
      "aria-label": `Daily time grid for ${day}`,
      "data-timeline-day": day,
      style: `--timeline-hours:${height}`,
    })
    .dropTarget({ accepts: [dragType], dropEffect: "move" })
    .on("drop", drop)
    .children(
      Array.from({ length: Math.ceil((end - start) / hour) }, (_, index) => {
        const time = start + index * hour;
        const slot = createEditor("block", day, selected?.id);
        return h.div
          .key(`slot-${time}`)
          .class("timeline-hour")
          .attr(
            "style",
            `--slot-start:${position(time)}%;--slot-height:${Math.min(position(time + hour), 100) - position(time)}%`,
          )
          .children(
            h.span
              .class("timeline-hour-label")
              .attr("aria-hidden", "true")
              .children(clock(time)),
            selected &&
              Button(h, {
                props: { disabled: options.busy },
                onPress: options.edit({
                  ...slot,
                  fields: {
                    ...slot.fields,
                    startTime: localDateTime(new Date(time)),
                    endTime: localDateTime(
                      new Date(Math.min(time + hour, end)),
                    ),
                  },
                }),
              })
                .class("timeline-slot")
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
        const detail = `${range} · ${duration(blockMinutes(block, day, now))}${block.endTime ? "" : " · Running"}`;
        const edit = Button(h, {
          props: { disabled: options.busy },
          onPress: options.edit(editBlock(block)),
        })
          .class("timeline-block-edit")
          .attr("aria-label", `Edit ${block.notes || name}: ${detail}`)
          .children(
            h.strong.children(block.notes || name),
            h.small.children(block.notes ? `${name} · ${detail}` : detail),
          );
        const completed = block.endTime !== null && !options.busy;
        const handle = (mode: "start" | "end") =>
          h.button
            .class("timeline-resize", `timeline-resize-${mode}`)
            .attrs({
              type: "button",
              "data-time-drag": mode,
              "aria-label": `Adjust block ${mode} time: ${block.notes || name}`,
              title:
                "Drag or use the up and down arrow keys to resize by 15 minutes",
            })
            .draggable(dragPayload(block, mode, day), { effectAllowed: "move" })
            .on("keydown", (event) => keyboard(block, mode, event), {
              preventDefault: true,
            });
        return [
          h.div
            .key(block.id)
            .class("timeline-block", !block.endTime && "timeline-running")
            .attrs({
              style: `--block-start:${top}%;--block-height:${bottom - top}%;--block-color:${color}`,
              "data-time-block": block.id,
              title: `${name}: ${detail}${block.notes ? ` · ${block.notes}` : ""}`,
            })
            .children(
              completed
                ? edit
                    .attr("data-time-drag", "move")
                    .draggable(dragPayload(block, "move", day), {
                      effectAllowed: "move",
                    })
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
          .class("timeline-now")
          .attrs({
            style: `top:${position(now)}%`,
            "aria-label": `Current time ${clock(now)}`,
          })
          .children(h.span.children(clock(now))),
    );
};

export const dayTimeline = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  labelId?: string,
) =>
  h.section
    .class("card")
    .attr("data-size", "sm")
    .onMount(trackTouch(options, [day]))
    .children(
      h.header.children(
        h.h2.children("Daily timeline"),
        h.p
          .class("timeline-summary")
          .children(total(day, now, options.data.blocks)),
      ),
      h.section.children(
        dayGrid(h, day, now, options, fullDay, [day], labelId),
      ),
    );

export const weekTimeline = <Msg>(
  h: Html.H<Msg>,
  week: string,
  now: number,
  options: Options<Msg>,
  links: { earlier: string; later: string },
  labelId?: string,
) => {
  const dates = weekDays(week);
  const today = dateKey(new Date(now));
  const dateRange = new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).formatRange(new Date(`${dates[0]}T12:00`), new Date(`${dates[6]}T12:00`));
  return h.section
    .class("card")
    .attr("data-size", "sm")
    .onMount(trackTouch(options, dates))
    .children(
      h.header
        .class("week-toolbar")
        .children(
          h.div.children(
            h.h2.children("Week timeline"),
            h.p.children(dateRange),
          ),
          h.div
            .class("button-group")
            .children(
              h.a
                .class("btn")
                .attr("data-variant", "outline")
                .attr("href", links.earlier)
                .children("Previous week"),
              h.a
                .class("btn")
                .attr("data-variant", "outline")
                .attr("href", links.later)
                .children("Next week"),
            ),
        ),
      h.section
        .class("timeline-week-scroll")
        .attr("tabindex", "0")
        .attr("aria-label", "Weekly timeline columns")
        .attr("aria-describedby", "week-timeline-help")
        .children(
          h.div.class("timeline-week").children(
            dates.map((day) => {
              const plan = options.data.days.find((item) => item.date === day);
              const date = new Date(`${day}T12:00`);
              return h.section
                .key(day)
                .class("timeline-week-day")
                .attr("data-day", day)
                .attr("data-today", day === today ? "" : undefined)
                .children(
                  h.div.class("timeline-week-heading").children(
                    h.header.class("week-day-title").children(
                      h.time.attr("datetime", day).children(
                        h.strong.children(
                          date.toLocaleDateString("en", { weekday: "long" }),
                        ),
                        h.span.children(
                          date.toLocaleDateString("en", {
                            month: "short",
                            day: "numeric",
                          }),
                        ),
                      ),
                      CreateMenu(h, options, day, {
                        scope: `week:${day}`,
                        compact: true,
                      }),
                    ),
                    plan && dayPlan(h, plan, options, true),
                    h.p
                      .class("timeline-summary")
                      .children(total(day, now, options.data.blocks)),
                  ),
                  dayGrid(h, day, now, options, fullDay, dates, labelId),
                );
            }),
          ),
        ),
      h.footer.children(
        h.p
          .attr("id", "week-timeline-help")
          .class("timeline-summary")
          .children(
            "Select an hour to add time. Drag a finished block or use Alt + arrow keys to move it.",
          ),
      ),
    );
};
