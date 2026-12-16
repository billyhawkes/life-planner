import { DateTime, Effect, Schema } from "effect";
import { Command, Component, Query, UiSchema } from "effect/ui";
import { PlannerHttp, type PlannerApi } from "@/lib/api-client";
import { plannerLocalDateTime, plannerWallTime } from "@/lib/planner-date";
import {
  decodeBlockForm,
  decodeProjectForm,
  BlockPayload,
  TimelineData,
  TimelineQueryArgs,
  TimelineTimestamp,
  StartTimerPayload,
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

const timelineWrites = {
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

export class TimelineQuery extends Query.Service<TimelineQuery>()("TimelineQuery", {
  args: TimelineQueryArgs.fields,
  success: TimelineData,
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ timeline }) => (query) =>
      timeline.readTimeline({ query }).pipe(Effect.mapError(() => "Could not load the timeline.")),
    ),
  );
}

export const RetryTimeline = Command.make("RetryTimeline", { args: TimelineQueryArgs.fields },
  (args) => TimelineQuery.invalidate(args).pipe(Effect.as(Component.noop)),
);

export const TimelineWrite = UiSchema.TaggedEnum({
  Save: {
    kind: Schema.Literals(["project", "block"]),
    id: Schema.NullOr(Schema.String),
    fields: Schema.Record(Schema.String, Schema.String),
  },
  Delete: { ...TimeId.fields, kind: Schema.Literals(["project", "block"]) },
  AdjustBlock: { ...TimeId.fields, payload: BlockPayload },
  Start: StartTimerPayload.fields,
  Stop: TimeId.fields,
  CancelTimer: TimeId.fields,
});

export class TimelineMutationError extends Schema.TaggedError<TimelineMutationError>()(
  "TimelineMutationError",
  { message: Schema.String, maximumReached: Schema.optional(Schema.Boolean) },
) {}

export class MutateTimeline extends Command.Service<MutateTimeline>()("MutateTimeline", {
  args: { action: TimelineWrite, scope: TimelineQueryArgs.fields.scope },
  success: Schema.String,
  error: TimelineMutationError,
  invalidates: () => [TimelineQuery],
  optimistic: ({ action, scope }) =>
    action._tag === "AdjustBlock"
      ? [TimelineQuery.patch({ scope }, (data) => ({
          ...data,
          blocks: data.blocks.map((block) =>
            block.id === action.id ? { ...block, ...action.payload } : block,
          ),
        }))]
      : [],
}) {
  static readonly live = this.toLayer(
    Effect.map(PlannerHttp, ({ timeline }) => ({ action }) =>
      TimelineWrite.match(action, {
        Save: ({ kind, id, fields }) => kind === "project"
          ? timelineWrites.saveProject(timeline, id, fields)
          : timelineWrites.saveBlock(timeline, id, fields),
        Delete: ({ kind, id }) => kind === "project"
          ? timeline.deleteProject({ params: { id } })
          : timelineWrites.removeBlock(timeline, id),
        AdjustBlock: ({ id, payload }) => timeline.updateTimeBlock({ params: { id }, payload }),
        Start: ({ labelId, confirmMaximum }) => timelineWrites.start(timeline, { labelId, confirmMaximum }),
        Stop: ({ id }) => timelineWrites.stop(timeline, id),
        CancelTimer: ({ id }) => timelineWrites.cancel(timeline, id),
      }).pipe(
        Effect.as(""),
        Effect.mapError((error) => new TimelineMutationError({
          maximumReached: error._tag === "TimelineError" && error.maximumReached === true,
          message: error._tag === "TimelineError"
            ? error.message
            : error._tag === "SchemaError"
              ? "Check the entered values and try again."
              : "The change could not be saved. Please try again.",
        })),
      ),
    ),
  );
}
