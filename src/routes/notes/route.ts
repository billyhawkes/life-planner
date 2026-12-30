import { Route } from "effect/ui";
import { navigationPaths } from "../paths";
import { NoteIdParams } from "@/services/notes/schema";

export const NotesRoute = Route.make(navigationPaths.notes);
export const NoteRoute = Route.make(navigationPaths.note, { params: NoteIdParams.fields });
export const newNoteId = "new";
