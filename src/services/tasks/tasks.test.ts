import { describe, expect, it } from "bun:test";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { SqlClient } from "effect/sql";
import { DatabaseTest } from "@/db";
import { localTimestampMillis } from "@/lib/planner-date";
import { Tasks } from "./index";
import { decodeTaskCompletion, decodeTaskForm } from "./schema";

describe("Task validation", () => {
  it("validates task forms and optional dates", async () => {
    expect(
      await Effect.runPromise(decodeTaskForm({ title: "  Buy milk  " })),
    ).toEqual({
      title: "Buy milk",
      date: null,
      notes: "",
      projectId: null,
    });
    expect(
      (
        await Effect.runPromise(
          decodeTaskForm({ title: "Leap day", date: "2028-02-29" }),
        )
      ).date,
    ).toBe("2028-02-29");
    expect(await Effect.runPromise(decodeTaskForm({
      title: "Agenda",
      notes: "    Example code\n\n**Next steps**",
      completed: "true",
    }))).toMatchObject({
      notes: "    Example code\n\n**Next steps**",
      completed: true,
    });
    const invalidValues: ReadonlyArray<Record<string, string>> = [
      { title: " " },
      { title: "x".repeat(201) },
      { title: "Task", date: "2026-02-29" },
      { title: "Task", date: "2026-04-31" },
      { title: "Task", date: "invalid" },
      { title: "Task", notes: "x".repeat(2001) },
      { title: "Task", completed: "yes" },
    ];
    for (const values of invalidValues) {
      expect(
        (await Effect.runPromise(decodeTaskForm(values).pipe(Effect.result)))
          ._tag,
      ).toBe("Failure");
    }
    expect(
      (
        await Effect.runPromise(
          decodeTaskCompletion({ completed: "yes" }).pipe(Effect.result),
        )
      )._tag,
    ).toBe("Failure");
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  "tasks PostgreSQL integration",
  () => {
    it(
      "persists inbox tasks, schedules, completes idempotently, reopens, and deletes",
      () =>
        Effect.runPromise(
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
              payload: { title: "Inbox", date: null, notes: "" },
            });
            ids.push(task.id);
            expect(task.completed).toBe(false);
            expect(task.date).toBeNull();
            expect(task.projectId).toBeNull();
            expect(yield* tasks.get({ id: task.id })).toEqual(task);
            expect(
              (yield* tasks.list({})).find((row) => row.id === task.id),
            ).toEqual(task);
            yield* Effect.gen(function* () {
              yield* TestClock.setTime(localTimestampMillis("2026-01-08T12:00"));
              const done = yield* tasks.create({
                payload: { title: "Already done", date: null, notes: "", completed: true },
              });
              ids.push(done.id);
              expect(done).toMatchObject({ completed: true, date: "2026-01-08" });
              for (const completed of [true, true, false]) {
                expect(yield* tasks.update({ id: task.id, payload: { completed } }))
                  .toMatchObject({ completed, date: "2026-01-08" });
                yield* TestClock.adjust("1 day");
              }
            }).pipe(Effect.provide(TestClock.layer()));
            const payload = {
              title: "Scheduled",
              date: "2026-11-21",
              notes: "Do this",
            };
            expect((yield* tasks.update({ id: task.id, payload }))?.date).toBe(
              "2026-11-21",
            );
            for (let i = 0; i < 2; i++) {
              expect(
                 yield* tasks.update({
                  id: task.id,
                  payload: { completed: true },
                }),
              ).toMatchObject({ completed: true, date: payload.date });
            }
            expect(
              yield* tasks.update({
                id: task.id,
                payload: { ...payload, date: null },
              }),
            ).toMatchObject({ completed: true, date: payload.date });
            expect(
               (yield* tasks.update({
                id: task.id,
                payload: { completed: false },
              }))?.completed,
            ).toBe(false);
            expect(
              yield* tasks.update({ id: "missing-task", payload }),
            ).toBeUndefined();
            expect(
               yield* tasks.update({
                id: "missing-task",
                payload: { completed: true },
              }),
            ).toBeUndefined();
            expect(yield* tasks.remove({ id: task.id })).toBe(true);
            expect(yield* tasks.remove({ id: task.id })).toBe(false);
            expect(yield* tasks.get({ id: task.id })).toBeUndefined();
          }).pipe(
            Effect.scoped,
            Effect.provide(
              Tasks.baseLayer.pipe(Layer.provideMerge(DatabaseTest)),
            ),
          ),
        ),
      15000,
    );
  },
);
