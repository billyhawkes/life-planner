import { DateTime, Option, Schema } from "effect";

export const PlannerDay = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/),
  Schema.makeFilter((value) => {
    if (value.startsWith("0000")) return false;
    const day = DateTime.make(`${value}T00:00:00Z`);
    return day._tag === "Some" && DateTime.formatIsoDate(day.value) === value;
  }),
).annotate({ identifier: "PlannerDay" });

export const PlannerMonth = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/),
).annotate({ identifier: "PlannerMonth" });

export const defaultPlannerTimeZone = "America/New_York";
export const plannerZone = DateTime.zoneMakeNamedUnsafe(defaultPlannerTimeZone);

export const inLocalZone = (instant: DateTime.DateTime.Input) =>
  DateTime.setZone(DateTime.makeUnsafe(instant), plannerZone);

export const localDay = (instant: DateTime.DateTime.Input) =>
  DateTime.formatIsoDate(inLocalZone(instant));

export const instantMillis = (value: string) =>
  DateTime.makeUnsafe(value).epochMilliseconds;

export const instantIso = (millis: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(Math.trunc(millis)));

export const mondayOf = (day: string) =>
  DateTime.formatIsoDate(
    DateTime.startOf(DateTime.makeUnsafe(day), "week", { weekStartsOn: 1 }),
  );

export const formatCalendarDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  DateTime.formatUtc(DateTime.makeUnsafe(day), { ...options, locale: "en" });

export const parseLocalTimestamp = (value: string): Option.Option<DateTime.DateTime> =>
  /^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value)
    ? DateTime.makeZoned(value, {
        timeZone: plannerZone,
        adjustForTimeZone: true,
      })
    : DateTime.make(value);

export const localTimestampMillis = (value: string) =>
  Option.match(parseLocalTimestamp(value), {
    onNone: () => NaN,
    onSome: (date) => date.epochMilliseconds,
  });

export const plannerDate = (now: number, timeZone: string) =>
  DateTime.formatIsoDate(DateTime.makeZonedUnsafe(now, { timeZone }));

export const plannerLocalDateTime = (instant: number, timeZone: string) =>
  DateTime.formatIsoOffset(
    DateTime.makeZonedUnsafe(instant, { timeZone }),
  ).slice(0, 16);

export const plannerWallTime = (value: string, timeZone: string) =>
  DateTime.makeZoned(value, { timeZone, adjustForTimeZone: true });
