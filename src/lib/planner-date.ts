import { DateTime } from "effect";

export const defaultPlannerTimeZone = "America/New_York";

export const plannerDate = (now: number, timeZone: string) =>
  DateTime.formatIsoDate(DateTime.makeZonedUnsafe(now, { timeZone }));

export const plannerLocalDateTime = (instant: number, timeZone: string) =>
  DateTime.formatIsoOffset(
    DateTime.makeZonedUnsafe(instant, { timeZone }),
  ).slice(0, 16);

export const plannerWallTime = (value: string, timeZone: string) =>
  DateTime.makeZoned(value, { timeZone, adjustForTimeZone: true });
