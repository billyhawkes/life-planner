import { DateTime, Effect, Layer, Schema } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { instantMillis, plannerLocalDateTime, plannerWallTime } from "@/lib/planner-date";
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

export class CreateProject extends UiHttpApi.CommandService<CreateProject>()("CreateProject", {
  ...timeline, endpoint: "createProject", invalidates,
}) {}

export class UpdateProject extends UiHttpApi.CommandService<UpdateProject>()("UpdateProject", {
  ...timeline, endpoint: "updateProject", invalidates,
}) {}

export class DeleteProject extends UiHttpApi.CommandService<DeleteProject>()("DeleteProject", {
  ...timeline, endpoint: "deleteProject", invalidates,
}) {}

export class CreateBlock extends UiHttpApi.CommandService<CreateBlock>()("CreateBlock", {
  ...timeline, endpoint: "createBlock", invalidates,
}) {}

export class UpdateBlock extends UiHttpApi.CommandService<UpdateBlock>()("UpdateBlock", {
  ...timeline, endpoint: "updateTimeBlock", invalidates,
  args: { ...TimeId.fields, payload: BlockPayload, scope: Schema.optional(TimelineQueryArgs.fields.scope) },
  request: ({ id, payload }) => ({ params: { id }, payload }),
  optimistic: ({ id, payload, scope }) =>
    scope !== undefined
      ? [TimelineQuery.patch({ scope }, (data) => ({
          ...data,
          blocks: data.blocks.map((block) =>
            block.id === id ? { ...block, ...payload } : block,
          ),
        }))]
      : [],
}) {}

export class DeleteBlock extends UiHttpApi.CommandService<DeleteBlock>()("DeleteBlock", {
  ...timeline, endpoint: "deleteBlock", invalidates,
}) {}

export class StartTimer extends UiHttpApi.CommandService<StartTimer>()("StartTimer", {
  ...timeline, endpoint: "startTimer", invalidates,
}) {}

export class StopTimer extends UiHttpApi.CommandService<StopTimer>()("StopTimer", {
  ...timeline, endpoint: "stopTimer", invalidates,
}) {}

export class CancelTimer extends UiHttpApi.CommandService<CancelTimer>()("CancelTimer", {
  ...timeline, endpoint: "cancelTimer", invalidates,
}) {}

export const timelineClientLayer = Layer.mergeAll(
  TimelineQuery.layer,
  CreateProject.layer, UpdateProject.layer, DeleteProject.layer,
  CreateBlock.layer, UpdateBlock.layer, DeleteBlock.layer,
  StartTimer.layer, StopTimer.layer, CancelTimer.layer,
);
