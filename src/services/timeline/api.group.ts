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
  ProjectPayload,
  ProjectUpdate,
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
  .annotate(OpenApi.Description, "Track time spent on projects and tasks.")
  .add(
    HttpApiEndpoint.get("readTimeline", "/api/timeline", {
      query: TimelineQueryArgs,
      success: TimelineData,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.post("createProject", "/api/projects", {
      payload: ProjectPayload,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.patch("updateProject", "/api/projects/:id", {
      params: TimeId,
      payload: ProjectUpdate,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
    }).annotate(OpenApi.Exclude, true),
  )
  .add(
    HttpApiEndpoint.delete("deleteProject", "/api/projects/:id", {
      params: TimeId,
      success: HttpApiSchema.Empty(204),
      error: mutationErrors,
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
        "Adds a label with targets for daily and weekly tracking.",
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
        "Replaces the selected label's settings and time targets.",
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
        "Archives the selected label while preserving its recorded time.",
      )
      .annotate(
        OpenApi.Summary,
        "Archive a project without deleting its recorded blocks",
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
        "Returns available labels with their daily and weekly targets.",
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
