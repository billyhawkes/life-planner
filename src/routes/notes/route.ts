import { Route } from "effect/ui";
import { NoteIdParams } from "@/services/notes/schema";

export const NotesRoute = Route.make("/notes");
export const NoteRoute = Route.make("/notes/:id", { params: NoteIdParams.fields });
export const newNoteId = "new";
