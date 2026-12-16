import { DateTime, Schema } from "effect";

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

export const plannerDate = (now: number, timeZone: string) =>
  DateTime.formatIsoDate(DateTime.makeZonedUnsafe(now, { timeZone }));

export const plannerLocalDateTime = (instant: number, timeZone: string) =>
  DateTime.formatIsoOffset(
    DateTime.makeZonedUnsafe(instant, { timeZone }),
  ).slice(0, 16);

export const plannerWallTime = (value: string, timeZone: string) =>
  DateTime.makeZoned(value, { timeZone, adjustForTimeZone: true });
