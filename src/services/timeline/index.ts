import { SecureRandom } from "effect/crypto";
import { Clock, Context, DateTime, Effect, Layer, Option, Schema } from "effect";
import { instantIso, instantMillis, localTimestampMillis } from "@/lib/planner-date";
import { SqlClient, SqlSchema } from "effect/sql";
import { beginBatch } from "@/db/batch";
import { maximumWarning } from "./helpers";
import {
  BlockPayload,
  LabelPayload,
  Project,
  ProjectWrite,
  RunningBlockStart,
  StartTimerPayload,
  TimeBlock,
  TimeBlockListRequest,
  TimeId,
  TimelineBlockWrite,
  TimelineError,
  TimelineProjectUpdate,
  TimelineListRequest,
  defaultProjectIcon,
} from "./schema";

export class Timeline extends Context.Service<Timeline>()("Timeline", {
  make: Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom.pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
    );
    const sql = yield* SqlClient.SqlClient;
    const fail = (message: string) => new TimelineError({ message });
    const protect = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.mapError((cause) =>
          cause instanceof TimelineError
            ? cause
            : new TimelineError({
                message: "Could not save or load time tracking data.",
                cause,
              }),
        ),
      );
    const projectColumns = sql`id, title AS name, status, notes, goal_type AS "goalType",
      goal_minutes AS "goalMinutes", weekly_goal_minutes AS "weeklyGoalMinutes", color, icon, archived`;
    const storedProject = Schema.Struct({ ...Project.fields, archived: Schema.BooleanFromBit });
    const projectList = SqlSchema.findAll({
      Request: TimelineListRequest,
      Result: storedProject,
      execute: () =>
        sql`SELECT ${projectColumns} FROM projects ORDER BY created_at, id`,
    });
    const blockTimes = sql`
      start_time AS "startTime", end_time AS "endTime"`;
    const blockList = SqlSchema.findAll({
      Request: TimeBlockListRequest,
      Result: TimeBlock,
      execute: ({ runningOnly }) =>
        sql`SELECT id, coalesce(task_id, label_id) AS "referenceId",
          CASE WHEN task_id IS NOT NULL THEN 'task' WHEN label_id IS NOT NULL THEN 'project' END AS "referenceType",
          ${blockTimes}, notes FROM time_blocks
          WHERE NOT ${Number(runningOnly ?? false)} OR end_time IS NULL ORDER BY start_time`,
    });
    const taskById = SqlSchema.findOneOption({
      Request: TimeId,
      Result: TimeId,
      execute: ({ id }) => sql`SELECT id FROM tasks WHERE id = ${id}`,
    });
    const labelById = SqlSchema.findOneOption({
      Request: TimeId,
      Result: storedProject,
      execute: ({ id }) =>
        sql`SELECT ${projectColumns} FROM projects WHERE id = ${id}`,
    });
    const archiveLabel = SqlSchema.findOneOption({
      Request: TimeId,
      Result: TimeId,
      execute: ({ id }) =>
        sql`UPDATE projects SET archived = true WHERE id = ${id} RETURNING id`,
    });
    const updateProject = SqlSchema.findOneOption({
      Request: TimelineProjectUpdate,
      Result: TimeId,
      execute: ({ id, payload }) =>
        sql`UPDATE projects SET title = coalesce(${payload.name ?? null}, title), notes = coalesce(${payload.notes ?? null}, notes),
           status = coalesce(${payload.status ?? null}, status), goal_type = coalesce(${payload.goalType ?? null}, goal_type),
           goal_minutes = coalesce(${payload.goalMinutes ?? null}, goal_minutes),
           weekly_goal_minutes = coalesce(${payload.weeklyGoalMinutes ?? null}, weekly_goal_minutes),
           color = coalesce(${payload.color ?? null}, color), icon = coalesce(${payload.icon ?? null}, icon)
          WHERE id = ${id} RETURNING id`,
    });
    const overlappingBlock = SqlSchema.findOneOption({
      Request: TimelineBlockWrite,
      Result: TimeId,
      execute: ({ id, payload }) =>
        sql`SELECT id FROM time_blocks WHERE id <> ${id}
          AND start_time < coalesce(${payload.endTime}, 'infinity')
          AND coalesce(end_time, 'infinity') > ${payload.startTime}
          AND NOT EXISTS (
            SELECT 1 FROM time_blocks WHERE id = ${id} AND start_time = ${payload.startTime}
              AND end_time IS NOT DISTINCT FROM ${payload.endTime}
          ) LIMIT 1`,
    });
    const updateBlock = ({ id, payload }: typeof TimelineBlockWrite.Type) =>
        sql`UPDATE time_blocks SET label_id = ${payload.referenceType === "project" ? payload.referenceId : null},
          task_id = ${payload.referenceType === "task" ? payload.referenceId : null},
          start_time = ${payload.startTime}, end_time = ${payload.endTime},
          notes = ${payload.notes} WHERE id = ${id}`;
    const runningBlockStart = SqlSchema.findOneOption({
      Request: TimelineListRequest,
      Result: RunningBlockStart,
      execute: () =>
        sql`SELECT start_time AS "startTime" FROM time_blocks WHERE end_time IS NULL`,
    });
    const deleteBlock = SqlSchema.findOneOption({
      Request: TimeId,
      Result: TimeId,
      execute: ({ id }) =>
        sql`DELETE FROM time_blocks WHERE id = ${id} RETURNING id`,
    });
    const listProjects = (input: typeof TimelineListRequest.Type) =>
      protect(projectList(input));
    const listLabels = (input: typeof TimelineListRequest.Type) =>
      listProjects(input).pipe(
        Effect.map((projects) =>
          projects.map(({ status: _status, notes: _notes, icon: _icon, ...tracking }) => tracking),
        ),
      );
    const listBlocks = (input: typeof TimeBlockListRequest.Type) =>
      protect(blockList(input));
    const patchProject = Effect.fn("Timeline.patchProject")(function* (input: typeof TimelineProjectUpdate.Type) {
      const updated = yield* updateProject(input);
      if (Option.isNone(updated)) return yield* fail("Project not found.");
    }, protect);
    const saveProject = Effect.fn("Timeline.saveProject")(function* (input: {
      id?: string | undefined;
      payload: typeof ProjectWrite.Type;
    }) {
      const payload = yield* Schema.decodeUnknownEffect(ProjectWrite)(
        input.payload,
      );
      if (input.id) {
        yield* patchProject({ id: input.id, payload });
      } else
        yield* sql`INSERT INTO projects (id, title, notes, status, goal_type, goal_minutes, weekly_goal_minutes, color, icon)
          VALUES (${yield* random.uuidV7()}, ${payload.name}, ${payload.notes ?? ""}, ${payload.status ?? "todo"},
            ${payload.goalType}, ${payload.goalMinutes}, ${payload.weeklyGoalMinutes}, ${payload.color},
            ${payload.icon ?? defaultProjectIcon})`;
    }, protect);
    const saveLabel = ({ id, payload }: { id?: string; payload: LabelPayload }) =>
      saveProject({ id, payload: { ...payload, goalType: payload.goalType ?? "minimum" } });
    const removeLabel = Effect.fn("Timeline.removeLabel")(
      (input: { id: string }) =>
        protect(
          Effect.gen(function* () {
              const removed = yield* archiveLabel(input);
              if (Option.isNone(removed))
                return yield* fail("Project not found.");
            }),
        ),
    );
    const saveBlock = Effect.fn("Timeline.saveBlock")(
      (input: { id?: string; payload: BlockPayload }) =>
        protect(
          Effect.gen(function* () {
              const commit = yield* beginBatch("timeline");
              const decoded = yield* Schema.decodeUnknownEffect(BlockPayload)(
                input.payload,
              );
              // Interpret datetime-local values exactly as the rendered calendar
              // does, then send explicit instants instead of relying on the DB timezone.
              const payload = {
                ...decoded,
                startTime: instantIso(localTimestampMillis(decoded.startTime)),
                endTime:
                  decoded.endTime === null
                    ? null
                    : instantIso(localTimestampMillis(decoded.endTime)),
              };
              const { referenceId, referenceType } = payload;
              if (!input.id && referenceId === null)
                return yield* fail("Choose a project or a task.");
              if (referenceId !== null && referenceType === "project") {
                const label = yield* labelById({ id: referenceId });
                if (Option.isNone(label))
                  return yield* fail("Choose an existing project.");
                if (label.value.archived && !input.id)
                  return yield* fail("Choose an active project.");
              }
              if (referenceId !== null && referenceType === "task" && Option.isNone(yield* taskById({ id: referenceId })))
                return yield* fail("Choose an existing task.");
              const overlapping = yield* overlappingBlock({
                id: input.id ?? "",
                payload,
              });
              if (Option.isSome(overlapping))
                return yield* fail(
                  "This block overlaps another block. Adjust its start or end time.",
                );
              if (input.id) {
                const [existing] = yield* sql`SELECT id FROM time_blocks WHERE id = ${input.id}`;
                if (!existing)
                  return yield* fail("Time block not found.");
                yield* commit([updateBlock({ id: input.id, payload })]);
              } else {
                yield* commit([sql`INSERT INTO time_blocks (id, label_id, task_id, start_time, end_time, notes)
                  VALUES (${yield* random.uuidV7()},
                    ${referenceType === "project" ? referenceId : null},
                    ${referenceType === "task" ? referenceId : null},
                    ${payload.startTime}, ${payload.endTime}, ${payload.notes})`]);
              }
            }),
        ),
    );
    const start = Effect.fn("Timeline.start")(
      (input: typeof StartTimerPayload.Type) =>
        protect(
          Effect.gen(function* () {
              const commit = yield* beginBatch("timeline");
              const { referenceId, referenceType } = input;
              const clockTime = yield* Clock.currentTimeMillis;
              if (referenceType === "project") {
                const project = yield* labelById({ id: referenceId });
                if (Option.isNone(project) || project.value.archived)
                  return yield* fail("Choose an active project.");
                if (!input.confirmMaximum) {
                  const warning = maximumWarning(project.value, yield* listBlocks({}), clockTime);
                  if (warning) return yield* new TimelineError({ message: warning, maximumReached: true });
                }
              } else if (Option.isNone(yield* taskById({ id: referenceId }))) {
                return yield* fail("Choose an existing task.");
              }
              const running = yield* runningBlockStart({});
              const now = instantIso(
                Option.isSome(running)
                  ? Math.max(clockTime, instantMillis(running.value.startTime) + 1)
                  : clockTime,
              );
              yield* commit([sql`UPDATE time_blocks SET end_time = ${now} WHERE end_time IS NULL`,
              sql`INSERT INTO time_blocks (id, label_id, task_id, start_time)
                VALUES (${yield* random.uuidV7()}, ${referenceType === "project" ? referenceId : null},
                  ${referenceType === "task" ? referenceId : null}, ${now})`]);
            }),
        ),
    );
    const stop = Effect.fn("Timeline.stop")((input: { id: string }) =>
      protect(
        Effect.gen(function* () {
            const now = DateTime.formatIso(yield* DateTime.now);
            yield* sql`UPDATE time_blocks SET end_time = max(${now}, strftime('%Y-%m-%dT%H:%M:%fZ', start_time, '+0.001 seconds')) WHERE id = ${input.id} AND end_time IS NULL`;
          }),
      ),
    );
    const removeBlock = Effect.fn("Timeline.removeBlock")(
      (input: { id: string }) =>
        protect(
          Effect.gen(function* () {
              const removed = yield* deleteBlock(input);
              if (Option.isNone(removed))
                return yield* fail("Time block not found.");
            }),
        ),
    );
    const cancel = Effect.fn("Timeline.cancel")((input: { id: string }) =>
      protect(
        Effect.gen(function* () {
            yield* sql`DELETE FROM time_blocks WHERE id = ${input.id} AND end_time IS NULL`;
          }),
      ),
    );
    return {
      listProjects,
      saveProject,
      patchProject,
      listLabels,
      listBlocks,
      saveLabel,
      removeLabel,
      saveBlock,
      start,
      stop,
      cancel,
      removeBlock,
    };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make);
}
