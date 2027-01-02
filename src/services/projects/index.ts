import { SecureRandom } from "effect/crypto";
import { emptyDescription } from "@/lib/description";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { defaultProjectIcon, Project, ProjectError, ProjectId, ProjectPatch, ProjectWrite } from "./schema";

export class Projects extends Context.Service<Projects>()("Projects", {
  make: Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom.pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
    const sql = yield* SqlClient.SqlClient;
    const fail = (message: string) => new ProjectError({ message });
    const protect = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.mapError((cause) =>
          cause instanceof ProjectError
            ? cause
            : new ProjectError({
                message: "Could not save or load projects.",
                cause,
              }),
        ),
      );
    const projectColumns = sql`id, title AS name, status, notes, goal_type AS "goalType",
      goal_minutes AS "goalMinutes", weekly_goal_minutes AS "weeklyGoalMinutes", color, icon, archived`;
    const storedProject = Schema.Struct({ ...Project.fields, archived: Schema.BooleanFromBit });
    const projectList = SqlSchema.findAll({
      Request: Schema.Struct({}),
      Result: storedProject,
      execute: () =>
        sql`SELECT ${projectColumns} FROM projects ORDER BY created_at, id`,
    });
    const projectById = SqlSchema.findOneOption({
      Request: ProjectId,
      Result: storedProject,
      execute: ({ id }) =>
        sql`SELECT ${projectColumns} FROM projects WHERE id = ${id}`,
    });
    const archiveProject = SqlSchema.findOneOption({
      Request: ProjectId,
      Result: ProjectId,
      execute: ({ id }) =>
        sql`UPDATE projects SET archived = true WHERE id = ${id} RETURNING id`,
    });
    const updateProject = SqlSchema.findOneOption({
      Request: ProjectPatch,
      Result: ProjectId,
      execute: ({ id, payload }) =>
        sql`UPDATE projects SET title = coalesce(${payload.name ?? null}, title), notes = coalesce(${payload.notes ?? null}, notes),
           status = coalesce(${payload.status ?? null}, status), goal_type = coalesce(${payload.goalType ?? null}, goal_type),
           goal_minutes = coalesce(${payload.goalMinutes ?? null}, goal_minutes),
           weekly_goal_minutes = coalesce(${payload.weeklyGoalMinutes ?? null}, weekly_goal_minutes),
           color = coalesce(${payload.color ?? null}, color), icon = coalesce(${payload.icon ?? null}, icon)
          WHERE id = ${id} RETURNING id`,
    });

    const list = protect(projectList({}));
    const find = (input: typeof ProjectId.Type) => protect(projectById(input));
    const archive = Effect.fn("Projects.archive")(function* (input: typeof ProjectId.Type) {
      const removed = yield* archiveProject(input);
      if (Option.isNone(removed)) return yield* fail("Project not found.");
    }, protect);
    const update = Effect.fn("Projects.update")(function* (input: typeof ProjectPatch.Type) {
      const updated = yield* updateProject(input);
      if (Option.isNone(updated)) return yield* fail("Project not found.");
    }, protect);
    const create = Effect.fn("Projects.create")(function* (input: typeof ProjectWrite.Type) {
      const payload = yield* Schema.decodeEffect(ProjectWrite)(input);
      yield* sql`INSERT INTO projects (id, title, notes, status, goal_type, goal_minutes, weekly_goal_minutes, color, icon)
          VALUES (${yield* random.uuidV7()}, ${payload.name}, ${payload.notes ?? emptyDescription}, ${payload.status ?? "todo"},
            ${payload.goalType}, ${payload.goalMinutes}, ${payload.weeklyGoalMinutes}, ${payload.color},
            ${payload.icon ?? defaultProjectIcon})`;
    }, protect);
    return { list, find, create, update, archive };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
}
