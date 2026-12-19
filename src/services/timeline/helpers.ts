import { inLocalZone, localDay, localTimestampMillis, mondayOf, PlannerDay } from "@/lib/planner-date";
import { DateTime, Schema } from "effect";
import type { TimeBlock, TimeLabel } from "./schema";

export const selectedDay = (value: string | undefined, today: string) =>
  Schema.is(PlannerDay)(value) ? value : today;
export const dayRange = (day: string, timeZone?: string) => {
  const zone = timeZone ?? DateTime.zoneMakeLocal();
  const midnight = (date: string) =>
    DateTime.makeZonedUnsafe(`${date}T00:00`, {
      timeZone: zone,
      adjustForTimeZone: true,
    }).epochMilliseconds;
  return { start: midnight(day), end: midnight(adjacentDay(day, 1)) };
};
export const blockMinutes = (
  block: TimeBlock,
  day: string,
  now: number,
  timeZone?: string,
) => {
  const range = dayRange(day, timeZone);
  return (
    Math.max(
      0,
      Math.min(
        block.endTime === null ? now : localTimestampMillis(block.endTime),
        range.end,
      ) - Math.max(localTimestampMillis(block.startTime), range.start),
    ) / 60000
  );
};
export const duration = (minutes: number) => {
  const total = Math.floor(minutes);
  return `${Math.floor(total / 60)}h ${total % 60}m`;
};
export const adjacentDay = (day: string, offset: number) =>
  DateTime.formatIsoDate(DateTime.add(DateTime.makeUnsafe(day), { days: offset }));
export const blockDateTime = (value: string) => {
  const date = inLocalZone(value);
  return DateTime.formatIsoOffset(date).slice(0, 23);
};
export const weekDays = (day: string) => {
  const monday = mondayOf(day);
  return Array.from({ length: 7 }, (_, index) => adjacentDay(monday, index));
};
export const weeklyMinutes = (
  blocks: readonly TimeBlock[],
  day: string,
  now: number,
  timeZone?: string,
) =>
  weekDays(day).reduce(
    (sum, date) =>
      sum +
      blocks.reduce(
        (total, block) => total + blockMinutes(block, date, now, timeZone),
        0,
      ),
    0,
  );
export const maximumWarning = (
  label: TimeLabel,
  blocks: readonly TimeBlock[],
  now: number,
) => {
  if (label.goalType !== "maximum") return undefined;
  const day = localDay(now);
  const matching = blocks.filter((block) => block.referenceType === "project" && block.referenceId === label.id);
  const periods = [];
  if (
    label.goalMinutes > 0 &&
    matching.reduce((sum, block) => sum + blockMinutes(block, day, now), 0) >=
      label.goalMinutes
  )
    periods.push("daily");
  if (
    label.weeklyGoalMinutes > 0 &&
    weeklyMinutes(matching, day, now) >= label.weeklyGoalMinutes
  )
    periods.push("weekly");
  return periods.length
    ? `${label.name} has reached its ${periods.join(" and ")} maximum. Start another slot anyway?`
    : undefined;
};
export type TimelineWindow = {
  readonly startHour: number;
  readonly endHour: number;
};
export const timelineWindow = (
  blocks: readonly TimeBlock[],
  days: readonly string[],
  now: number,
): TimelineWindow => {
  let startHour = 6;
  let endHour = 22;
  for (const day of days) {
    const range = dayRange(day);
    for (const block of blocks) {
      if (blockMinutes(block, day, now) <= 0) continue;
      const start = Math.max(localTimestampMillis(block.startTime), range.start);
      const end = Math.min(
        block.endTime === null ? now : localTimestampMillis(block.endTime),
        range.end,
      );
      const hour = (instant: number) =>
        DateTime.getPart(inLocalZone(instant), "hour");
      startHour = Math.min(startHour, hour(start));
      endHour = Math.max(
        endHour,
        end === range.end ? 24 : Math.min(24, hour(end) + 1),
      );
    }
  }
  return { startHour, endHour };
};
