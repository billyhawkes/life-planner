import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import { Note, NoteIdParams, NotePayload, NoteUpdate } from "./schema";

export const NotesApiGroup = HttpApiGroup.make("notes")
  .annotate(OpenApi.Title, "Notes")
  .annotate(
    OpenApi.Description,
    "Standalone planner notes with JSON-encoded Tiptap descriptions",
  )
  .add(
    HttpApiEndpoint.get("listNotes", "/api/notes", {
      success: Schema.Array(Note),
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Returns all standalone planner notes and their JSON-encoded Tiptap descriptions.",
      )
      .annotate(OpenApi.Summary, "List notes"),
  )
  .add(
    HttpApiEndpoint.post("createNote", "/api/notes", {
      payload: NotePayload,
      success: Note,
      error: HttpApiError.InternalServerError,
    })
      .annotate(
        OpenApi.Description,
        "Saves a new note and returns its assigned ID and content.",
      )
      .annotate(OpenApi.Summary, "Create a note"),
  )
  .add(
    HttpApiEndpoint.put("updateNote", "/api/notes/:id", {
      params: NoteIdParams,
      payload: NotePayload,
      success: Note,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Replaces the note's editable content with the submitted values.",
      )
      .annotate(OpenApi.Summary, "Edit a note"),
  )
  .add(
    HttpApiEndpoint.patch("patchNote", "/api/notes/:id", {
      params: NoteIdParams,
      payload: NoteUpdate,
      success: Note,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Updates the supplied fields while retaining omitted values.",
      )
      .annotate(OpenApi.Summary, "Edit individual note fields"),
  )
  .add(
    HttpApiEndpoint.delete("deleteNote", "/api/notes/:id", {
      params: NoteIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    })
      .annotate(
        OpenApi.Description,
        "Removes the selected note and returns no content.",
      )
      .annotate(OpenApi.Summary, "Delete a note"),
  );
