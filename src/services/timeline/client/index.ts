import { DateTime, Effect, Schema } from "effect";
import type { PlannerApi } from "@/lib/api-client";
import { plannerLocalDateTime, plannerWallTime } from "@/lib/planner-date";
import {
  decodeBlockForm,
  decodeProjectForm,
  TimelineTimestamp,
  type StartTimerPayload,
} from "../schema";

export const blockFormInstants = (
  fields: Readonly<Record<string, string>>,
  original: Readonly<Record<string, string>>,
  timeZone: string,
) => {
  const instant = (value = "", previous?: string) => {
    if (
      !Schema.is(TimelineTimestamp)(value) ||
      /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    )
      return value;
    // Keep the exact instant when a displayed time is unchanged, including
    // the second occurrence of an hour when clocks go back.
    if (
      previous &&
      plannerLocalDateTime(Date.parse(previous), timeZone) === value
    )
      return previous;
    const zoned = plannerWallTime(value, timeZone);
    return zoned._tag === "Some" ? DateTime.formatIso(zoned.value) : value;
  };
  return {
    ...fields,
    startTime: instant(fields.startTime, original.originalStartTime),
    endTime: instant(fields.endTime, original.originalEndTime),
  };
};

export const timelineWrites = {
  saveProject: (
    api: PlannerApi["timeline"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeProjectForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateProject({ params: { id }, payload })
          : api.createProject({ payload }),
      ),
    ),
  saveBlock: (
    api: PlannerApi["timeline"],
    id: string | null,
    fields: Readonly<Record<string, string>>,
  ) =>
    decodeBlockForm(fields).pipe(
      Effect.flatMap((payload) =>
        id
          ? api.updateTimeBlock({ params: { id }, payload })
          : api.createBlock({ payload }),
      ),
    ),
  removeBlock: (api: PlannerApi["timeline"], id: string) =>
    api.deleteBlock({ params: { id } }),
  start: (
    api: PlannerApi["timeline"],
    payload: typeof StartTimerPayload.Type,
  ) => api.startTimer({ payload }),
  stop: (api: PlannerApi["timeline"], id: string) =>
    api.stopTimer({ params: { id } }),
  cancel: (api: PlannerApi["timeline"], id: string) =>
    api.cancelTimer({ params: { id } }),
};
