import { Effect, Option } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { Notes } from "./index";
import type { NoteIdParams, NoteUpdate } from "./schema";

const internalServerError = () => new HttpApiError.InternalServerError({});

const updateNote = Effect.fn("Notes.updateNote")(function* ({
  params,
  payload,
}: {
  params: typeof NoteIdParams.Type;
  payload: typeof NoteUpdate.Type;
}) {
  const notes = yield* Notes;
  const note = yield* notes
    .update({ ...params, payload })
    .pipe(Effect.mapError(internalServerError));
  if (Option.isNone(note)) return yield* new HttpApiError.NotFound({});
  return note.value;
});

export const notesHandler = HttpApiBuilder.group(
  LifePlannerApi,
  "notes",
  (handlers) =>
    handlers
      .handle("listNotes", () =>
        Notes.use((notes) =>
          notes.list().pipe(Effect.mapError(internalServerError)),
        ),
      )
      .handle("createNote", ({ payload }) =>
        Notes.use((notes) =>
          notes.create(payload).pipe(Effect.mapError(internalServerError)),
        ),
      )
      .handle("updateNote", updateNote)
      .handle("patchNote", updateNote)
      .handle("deleteNote", ({ params }) =>
        Effect.gen(function* () {
          const notes = yield* Notes;
          const note = yield* notes
            .remove(params)
            .pipe(Effect.mapError(internalServerError));
          if (Option.isNone(note)) return yield* new HttpApiError.NotFound({});
        }),
      ),
);
