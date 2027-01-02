import { describe, it, expect } from "@effect/vitest";
import { emptyDescription, encodeDescription } from "@/lib/description";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { SqlClient } from "effect/sql";
import { BunServices } from "@effect/platform-bun";
import { DatabaseTest } from "@/db/test";
import { localTimestampMillis } from "@/lib/planner-date";
import { Tasks } from "./index";
import { decodeTaskForm } from "./schema";

describe("Task validation", () => {
  it.effect("validates task forms and optional dates", () =>
    Effect.gen(function* () {
      expect(yield* decodeTaskForm({ title: "  Buy milk  " })).toEqual({
        title: "Buy milk",
        date: null,
        notes: emptyDescription,
        projectId: null,
      });
      expect(
        (yield* decodeTaskForm({ title: "Leap day", date: "2028-02-29" })).date,
      ).toBe("2028-02-29");
      const notes = encodeDescription({ type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "x".repeat(5000) }] },
      ] });
      expect(yield* decodeTaskForm({ title: "Task", notes, status: "done" })).toMatchObject({ notes, status: "done" });
      const invalidValues: ReadonlyArray<Record<string, string>> = [
        { title: "Task", notes: "plain text" },
        { title: "Task", notes: '{"type":"paragraph"}' },
        { title: " " },
        { title: "x".repeat(201) },
        { title: "Task", date: "2026-02-29" },
        { title: "Task", date: "2026-04-31" },
        { title: "Task", date: "invalid" },
        { title: "Task", status: "yes" },
      ];
      for (const values of invalidValues) {
        expect((yield* decodeTaskForm(values).pipe(Effect.result))._tag).toBe(
          "Failure",
        );
      }
    }),
  );
});

describe("tasks SQLite integration", () => {
  it.effect(
    "persists inbox tasks, schedules, completes idempotently, reopens, and deletes",
    () =>
      Effect.gen(function* () {
        const tasks = yield* Tasks;
        const sql = yield* SqlClient.SqlClient;
        const ids: string[] = [];
        yield* Effect.addFinalizer(() =>
          ids.length
            ? sql`DELETE FROM tasks WHERE id IN ${sql.in(ids)}`.pipe(
                Effect.orDie,
              )
            : Effect.void,
        );
        const task = yield* tasks.create({
          payload: { title: "Inbox", date: null, notes: emptyDescription },
        });
        ids.push(task.id);
        expect(task.status).toBe("todo");
        expect(task.date).toBeNull();
        expect(task.projectId).toBeNull();
        expect(task.type).toBeNull();
        expect(yield* tasks.get({ id: task.id })).toEqual(task);
        expect(
          (yield* tasks.list({})).find((row) => row.id === task.id),
        ).toEqual(task);
        yield* Effect.gen(function* () {
          yield* TestClock.setTime(localTimestampMillis("2026-01-08T12:00"));
          const done = yield* tasks.create({
            payload: {
              title: "Already done",
              date: null,
              notes: emptyDescription,
              status: "done",
            },
          });
          ids.push(done.id);
          expect(done).toMatchObject({ status: "done", date: "2026-01-08" });
          for (const status of ["done", "done", "todo"] as const) {
            expect(
              yield* tasks.update({ id: task.id, payload: { status } }),
            ).toMatchObject({ status, date: "2026-01-08" });
            yield* TestClock.adjust("1 day");
          }
        }).pipe(Effect.provide(TestClock.layer()));
        const payload = {
          title: "Scheduled",
          date: "2026-11-21",
          notes: encodeDescription({ type: "doc", content: [
            { type: "paragraph", content: [{ type: "text", text: "Do this" }] },
          ] }),
        };
        expect((yield* tasks.update({ id: task.id, payload }))?.date).toBe(
          "2026-11-21",
        );
        expect(
          (yield* tasks.update({ id: task.id, payload: { type: "bug" } }))
            ?.type,
        ).toBe("bug");
        expect(
          (yield* tasks.update({
            id: task.id,
            payload: { type: "improvement" },
          }))?.type,
        ).toBe("improvement");
        expect(
          (yield* tasks.update({ id: task.id, payload: { type: null } }))?.type,
        ).toBeNull();
        for (let i = 0; i < 2; i++) {
          expect(
            yield* tasks.update({
              id: task.id,
              payload: { status: "done" },
            }),
          ).toMatchObject({ status: "done", date: payload.date });
        }
        expect(
          yield* tasks.update({
            id: task.id,
            payload: { ...payload, date: null },
          }),
        ).toMatchObject({ status: "done", date: payload.date });
        expect(
          (yield* tasks.update({
            id: task.id,
            payload: { status: "todo" },
          }))?.status,
        ).toBe("todo");
        expect(
          yield* tasks.update({ id: "missing-task", payload }),
        ).toBeUndefined();
        expect(
          yield* tasks.update({
            id: "missing-task",
            payload: { status: "done" },
          }),
        ).toBeUndefined();
        expect(yield* tasks.remove({ id: task.id })).toBe(true);
        expect(yield* tasks.remove({ id: task.id })).toBe(false);
        expect(yield* tasks.get({ id: task.id })).toBeUndefined();
      }).pipe(
        Effect.scoped,
        Effect.provide(
          Tasks.baseLayer.pipe(
            Layer.provideMerge(DatabaseTest),
            Layer.provide(BunServices.layer),
          ),
        ),
      ),
    15000,
  );
});
