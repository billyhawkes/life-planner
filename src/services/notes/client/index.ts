import { Effect, Layer } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";

const target = { api: LifePlannerApi, client: LifePlannerApiClient, group: "notes" } as const;

export class NoteQuery extends UiHttpApi.QueryService<NoteQuery>()("NoteQuery", {
  ...target,
  endpoint: "listNotes",
  staleTime: "30 seconds",
}) {}

export const RetryNotes = Command.make(
  "RetryNotes",
  { args: {} },
  () => NoteQuery.invalidate().pipe(Effect.as(Component.noop)),
);

const invalidates = () => [NoteQuery];

export class CreateNote extends UiHttpApi.CommandService<CreateNote>()("CreateNote", {
  ...target, endpoint: "createNote", invalidates,
}) {}

export class UpdateNote extends UiHttpApi.CommandService<UpdateNote>()("UpdateNote", {
  ...target, endpoint: "patchNote", invalidates,
  optimistic: ({ params: { id }, payload }) => [
    NoteQuery.patch({}, (notes) => notes.map((note) => note.id === id ? {
      ...note,
      name: payload.name ?? note.name,
      description: payload.description ?? note.description,
    } : note)),
  ],
}) {}

export class DeleteNote extends UiHttpApi.CommandService<DeleteNote>()("DeleteNote", {
  ...target, endpoint: "deleteNote", invalidates,
}) {}

export const noteClientLayer = Layer.mergeAll(NoteQuery.layer, CreateNote.layer, UpdateNote.layer, DeleteNote.layer);
