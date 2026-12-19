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
  .annotate(OpenApi.Description, "Standalone planner notes with Markdown descriptions")
  .add(
    HttpApiEndpoint.get("listNotes", "/api/notes", {
      success: Schema.Array(Note),
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "List notes"),
  )
  .add(
    HttpApiEndpoint.post("createNote", "/api/notes", {
      payload: NotePayload,
      success: Note,
      error: HttpApiError.InternalServerError,
    }).annotate(OpenApi.Summary, "Create a note"),
  )
  .add(
    HttpApiEndpoint.put("updateNote", "/api/notes/:id", {
      params: NoteIdParams,
      payload: NotePayload,
      success: Note,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Edit a note"),
  )
  .add(
    HttpApiEndpoint.patch("patchNote", "/api/notes/:id", {
      params: NoteIdParams,
      payload: NoteUpdate,
      success: Note,
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Edit individual note fields"),
  )
  .add(
    HttpApiEndpoint.delete("deleteNote", "/api/notes/:id", {
      params: NoteIdParams,
      success: HttpApiSchema.Empty(204),
      error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
    }).annotate(OpenApi.Summary, "Delete a note"),
  );
