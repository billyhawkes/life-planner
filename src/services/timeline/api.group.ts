import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import {
  BlockPayload,
  LabelPayload,
  StartTimerPayload,
  TimeBlock,
  TimeLabel,
  TimelineError,
  TimeId,
  TimelineData,
  TimelineQueryArgs,
} from "./schema";

const mutationErrors = [
  TimelineError.pipe(HttpApiSchema.status(400)),
  HttpApiError.InternalServerError,
];

export const TimelineApiGroup = HttpApiGroup.make("timeline")
  .annotate(OpenApi.Title, "Timeline")
  .annotate(OpenApi.Description, "Track time spent on projects and tasks. Time labels are a legacy view of projects and share their IDs.")
  .add(
    HttpApiEndpoint.get("readTimeline", "/api/timeline", {
      query: TimelineQueryArgs,
      success: TimelineData,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.post("createLabel", "/api/timeline/labels", {
      payload: LabelPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Creates a project with time targets, to-do status and empty notes.",
      )
      .annotate(
        OpenApi.Summary,
        "Create a time tracking label and its daily and weekly goals",
      ),
  )
  .add(
    HttpApiEndpoint.patch("updateTimeLabel", "/api/timeline/labels/:id", {
      params: TimeId,
      payload: LabelPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Updates the project's name, color and time targets while preserving its status and notes.",
      )
      .annotate(
        OpenApi.Summary,
        "Update a time tracking label and its daily and weekly goals",
      ),
  )
  .add(
    HttpApiEndpoint.delete("deleteTimeLabel", "/api/timeline/labels/:id", {
      params: TimeId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Archives the underlying project while preserving its recorded time.",
      )
      .annotate(
        OpenApi.Summary,
        "Archive a time label and its project",
      ),
  )
  .add(
    HttpApiEndpoint.delete("deleteBlock", "/api/timeline/blocks/:id", {
      params: TimeId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Removes the selected block from the timeline.",
      )
      .annotate(OpenApi.Summary, "Delete a recorded time block"),
  )
  .add(
    HttpApiEndpoint.post("startTimer", "/api/timeline/timer", {
      payload: StartTimerPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Ends any active timer and begins a block for the selected reference.",
      )
      .annotate(
        OpenApi.Summary,
        "Start tracking time for a project or task, stopping any currently running timer",
      ),
  )
  .add(
    HttpApiEndpoint.post("stopTimer", "/api/timeline/blocks/:id/stop", {
      params: TimeId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Finishes the identified block and retains it in the timeline.",
      )
      .annotate(OpenApi.Summary, "Stop a running time block"),
  )
  .add(
    HttpApiEndpoint.delete("cancelTimer", "/api/timeline/blocks/:id/timer", {
      params: TimeId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Description,
        "Removes the active block without recording elapsed time.",
      )
      .annotate(OpenApi.Summary, "Discard a running timer without saving it"),
  )
  .add(
    HttpApiEndpoint.get("listLabels", "/api/timeline/labels", {
      success: Schema.Array(TimeLabel),
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Returns tracking fields for all projects, including archived projects. Use the project list for status and notes.",
      )
      .annotate(OpenApi.Summary, "List time tracking labels and goals"),
  )
  .add(
    HttpApiEndpoint.get("listBlocks", "/api/timeline/blocks", {
      success: Schema.Array(TimeBlock),
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Returns the timeline history with UTC times and associated references.",
      )
      .annotate(
        OpenApi.Summary,
        "List recorded time blocks with their project or task reference and UTC timestamps",
      ),
  )
  .add(
    HttpApiEndpoint.post("createBlock", "/api/timeline/blocks", {
      payload: BlockPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Summary,
        "Create a time block for a project or task; overlapping blocks are rejected",
      )
      .annotate(
        OpenApi.Description,
        "Use timestamps with an explicit timezone offset. Set referenceType to project or task and referenceId to its ID.",
      ),
  )
  .add(
    HttpApiEndpoint.patch("updateTimeBlock", "/api/timeline/blocks/:id", {
      params: TimeId,
      payload: BlockPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    })
      .annotate(
        OpenApi.Summary,
        "Update an existing time block; overlapping blocks are rejected",
      )
      .annotate(
        OpenApi.Description,
        "Supply all block fields and timestamps with an explicit timezone offset. Read the existing block before editing.",
      ),
  );
