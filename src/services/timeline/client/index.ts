import { DateTime, Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { instantIso, instantMillis, plannerLocalDateTime, plannerWallTime } from "@/lib/planner-date";
import {
  BlockPayload,
  TimelineQueryArgs,
  TimelineTimestamp,
  TimeId,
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
      plannerLocalDateTime(instantMillis(previous), timeZone) === value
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

const timeline = { api: LifePlannerApi, client: LifePlannerApiClient, group: "timeline" } as const;

export class TimelineQuery extends UiHttpApi.QueryService<TimelineQuery>()("TimelineQuery", {
  ...timeline, endpoint: "readTimeline",
  args: TimelineQueryArgs.fields,
  request: (query) => ({ query }),
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {}

export const RetryTimeline = Command.make("RetryTimeline", { args: TimelineQueryArgs.fields },
  (args) => TimelineQuery.invalidate(args).pipe(Effect.as(Component.noop)),
);

const invalidates = () => [TimelineQuery];

export class CreateBlock extends UiHttpApi.CommandService<CreateBlock>()("CreateBlock", {
  ...timeline, endpoint: "createBlock", invalidates,
  optimistic: ({ payload }) => {
    const block = { ...payload, id: crypto.randomUUID() };
    return [TimelineQuery.patchAll((data, { scope }) => scope === "running" && block.endTime !== null ? data : {
      ...data, blocks: [...data.blocks, block].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    })];
  },
}) {}

export class UpdateBlock extends UiHttpApi.CommandService<UpdateBlock>()("UpdateBlock", {
  ...timeline, endpoint: "updateTimeBlock", invalidates,
  args: { ...TimeId.fields, payload: BlockPayload, scope: Schema.optional(TimelineQueryArgs.fields.scope) },
  request: ({ id, payload }) => ({ params: { id }, payload }),
  optimistic: ({ id, payload, scope }) => [
    TimelineQuery.patchAll((data, args) => scope !== undefined && args.scope !== scope ? data : ({
      ...data,
      blocks: data.blocks.map((block) => block.id === id ? { ...block, ...payload } : block)
        .filter((block) => args.scope === "all" || block.endTime === null),
    })),
  ],
}) {}

export class DeleteBlock extends UiHttpApi.CommandService<DeleteBlock>()("DeleteBlock", {
  ...timeline, endpoint: "deleteBlock", invalidates,
  optimistic: ({ params: { id } }) => [
    TimelineQuery.patchAll((data) => ({ ...data, blocks: data.blocks.filter((block) => block.id !== id) })),
  ],
}) {}

export class StartTimer extends UiHttpApi.CommandService<StartTimer>()("StartTimer", {
  ...timeline, endpoint: "startTimer", invalidates,
  optimistic: ({ payload: { referenceType, referenceId } }) => {
    const id = crypto.randomUUID();
    const now = DateTime.nowUnsafe().epochMilliseconds;
    return [TimelineQuery.patchAll((data, { scope }) => {
      const running = data.blocks.find((block) => block.endTime === null);
      const startTime = instantIso(running ? Math.max(now, instantMillis(running.startTime) + 1) : now);
      const previous = scope === "running" ? [] : data.blocks.map((block) =>
        block.endTime === null ? { ...block, endTime: startTime } : block);
      return { ...data, blocks: [...previous, { id, referenceType, referenceId, startTime, endTime: null, notes: "" }] };
    })];
  },
}) {}

export class StopTimer extends UiHttpApi.CommandService<StopTimer>()("StopTimer", {
  ...timeline, endpoint: "stopTimer", invalidates,
  optimistic: ({ params: { id } }) => {
    const now = DateTime.nowUnsafe().epochMilliseconds;
    return [TimelineQuery.patchAll((data, { scope }) => ({
      ...data,
      blocks: scope === "running" ? data.blocks.filter((block) => block.id !== id)
        : data.blocks.map((block) => block.id === id && block.endTime === null
          ? { ...block, endTime: instantIso(Math.max(now, instantMillis(block.startTime) + 1)) } : block),
    }))];
  },
}) {}

export class CancelTimer extends UiHttpApi.CommandService<CancelTimer>()("CancelTimer", {
  ...timeline, endpoint: "cancelTimer", invalidates,
  optimistic: ({ params: { id } }) => [
    TimelineQuery.patchAll((data) => ({
      ...data, blocks: data.blocks.filter((block) => block.id !== id || block.endTime !== null),
    })),
  ],
}) {}

export const timelineClientLayer = Layer.mergeAll(
  TimelineQuery.layer,
  CreateBlock.layer, UpdateBlock.layer, DeleteBlock.layer,
  StartTimer.layer, StopTimer.layer, CancelTimer.layer,
);
