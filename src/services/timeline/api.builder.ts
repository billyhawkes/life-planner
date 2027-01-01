import { Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Timeline } from "./index";
import { TimelineError } from "./schema";

const timelineApiError = (error: TimelineError) =>
  error.cause === undefined
    ? new TimelineError({
        message: error.message,
        maximumReached: error.maximumReached,
      })
    : new HttpApiError.InternalServerError({});

export const timelineHandler = HttpApiBuilder.group(
  LifePlannerApi,
  "timeline",
  (handlers) =>
    handlers
      .handle("readTimeline", ({ query }) =>
        Effect.gen(function* () {
          const service = yield* Timeline;
          return {
            projects: yield* service.listProjects({}),
            blocks: yield* service.listBlocks({ runningOnly: query.scope === "running" }),
          };
        }).pipe(Effect.mapError(() => new HttpApiError.InternalServerError({}))),
      )
      .handle("listProjects", () =>
        Effect.flatMap(Timeline, (service) => service.listProjects({})).pipe(
          Effect.mapError(() => new HttpApiError.InternalServerError({})),
        ),
      )
      .handle("createProject", ({ payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service.saveProject({ payload }).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("updateProject", ({ params, payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service.patchProject({ ...params, payload }).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("deleteProject", ({ params }) =>
        Effect.flatMap(Timeline, (service) =>
          service.removeLabel(params).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("createLabel", ({ payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service
            .saveLabel({ payload })
            .pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("updateTimeLabel", ({ params, payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service
            .saveLabel({ id: params.id, payload })
            .pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("deleteTimeLabel", ({ params }) =>
        Effect.flatMap(Timeline, (service) =>
          service.removeLabel(params).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("deleteBlock", ({ params }) =>
        Effect.flatMap(Timeline, (service) =>
          service.removeBlock(params).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("startTimer", ({ payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service.start(payload).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("stopTimer", ({ params }) =>
        Effect.flatMap(Timeline, (service) =>
          service.stop(params).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("cancelTimer", ({ params }) =>
        Effect.flatMap(Timeline, (service) =>
          service.cancel(params).pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("listLabels", () =>
        Effect.flatMap(Timeline, (service) =>
          service
            .listLabels({})
            .pipe(
              Effect.mapError(() => new HttpApiError.InternalServerError({})),
            ),
        ),
      )
      .handle("listBlocks", () =>
        Effect.flatMap(Timeline, (service) =>
          service
            .listBlocks({})
            .pipe(
              Effect.mapError(() => new HttpApiError.InternalServerError({})),
            ),
        ),
      )
      .handle("createBlock", ({ payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service
            .saveBlock({ payload })
            .pipe(Effect.mapError(timelineApiError)),
        ),
      )
      .handle("updateTimeBlock", ({ params, payload }) =>
        Effect.flatMap(Timeline, (service) =>
          service
            .saveBlock({ id: params.id, payload })
            .pipe(Effect.mapError(timelineApiError)),
        ),
      ),
);
