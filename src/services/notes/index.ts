import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { Note, NoteIdParams, NotePayload, UpdateNoteRequest } from "./schema";

export class Notes extends Context.Service<Notes>()("Notes", {
  make: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const list = SqlSchema.findAll({
      Request: Schema.Void,
      Result: Note,
      execute: () => sql`SELECT id, name, description FROM notes ORDER BY name, id`,
    });
    const create = SqlSchema.findOne({
      Request: NotePayload,
      Result: Note,
      execute: ({ name, description }) => sql`
        INSERT INTO notes (name, description) VALUES (${name}, ${description})
        RETURNING id, name, description`,
    });
    const update = SqlSchema.findOneOption({
      Request: UpdateNoteRequest,
      Result: Note,
      execute: ({ id, payload: { name, description } }) => sql`
        UPDATE notes SET name = COALESCE(${name ?? null}, name),
          description = COALESCE(${description ?? null}, description)
        WHERE id = ${id} RETURNING id, name, description`,
    });
    const remove = SqlSchema.findOneOption({
      Request: NoteIdParams,
      Result: NoteIdParams,
      execute: ({ id }) => sql`DELETE FROM notes WHERE id = ${id} RETURNING id`,
    });
    return { list, create, update, remove };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
}
