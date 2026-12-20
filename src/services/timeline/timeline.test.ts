import { describe, expect, it } from "bun:test";
import { Clock, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { SqlClient } from "effect/sql";
import { BunServices } from "@effect/platform-bun";
import { DatabaseTest } from "@/db";
import { Timeline } from "./index";
import {
  blockMinutes,
  dayRange,
  weekDays,
  weeklyMinutes,
  maximumWarning,
} from "./helpers";
import { instantIso, instantMillis, localDay } from "@/lib/planner-date";
import { decodeBlockForm, decodeProjectForm } from "./schema";

describe("Time validation", () => {
  it("warns at daily and weekly maximums, but not minimums or unset targets", () => {
    const now = new Date("2026-01-08T12:00:00").getTime();
    const label = {
      id: "work",
      name: "Work",
      goalType: "maximum" as const,
      goalMinutes: 60,
      weeklyGoalMinutes: 120,
      color: "#15803d",
    };
    const blocks = [
      {
        id: "today",
        referenceId: "work",
        referenceType: "project" as const,
        startTime: new Date("2026-01-08T11:00:00").toISOString(),
        endTime: null,
        notes: "",
      },
    ];
    expect(maximumWarning(label, blocks, now)).toContain("daily maximum");
    expect(maximumWarning(label, blocks, now - 1)).toBeUndefined();
    const previous = {
      ...blocks[0]!,
      id: "previous",
      startTime: new Date("2026-01-07T11:00:00").toISOString(),
      endTime: new Date("2026-01-07T12:00:00").toISOString(),
    };
    expect(maximumWarning(label, [...blocks, previous], now)).toContain(
      "daily and weekly maximum",
    );
    expect(
      maximumWarning({ ...label, goalMinutes: 0 }, [...blocks, previous], now),
    ).toContain("weekly maximum");
    expect(
      maximumWarning(
        { ...label, goalType: "minimum" },
        [...blocks, previous],
        now,
      ),
    ).toBeUndefined();
    expect(
      maximumWarning(
        { ...label, goalMinutes: 0, weeklyGoalMinutes: 0 },
        blocks,
        now,
      ),
    ).toBeUndefined();
    expect(
      maximumWarning(label, [{ ...previous, referenceId: "hobby" }], now),
    ).toBeUndefined();
  });

  it("validates minimum and maximum goal types", async () => {
    for (const goalType of ["minimum", "maximum"] as const) {
      const payload = await Effect.runPromise(
        decodeProjectForm({
          name: "Goal",
          goalType,
          goalMinutes: "60",
          color: "#15803d",
        }),
      );
      expect(payload.goalType).toBe(goalType);
    }
    const result = await Effect.runPromise(
      decodeProjectForm({
        name: "Goal",
        goalType: "other",
        goalMinutes: "60",
        color: "#15803d",
      }).pipe(Effect.result),
    );
    expect(result._tag).toBe("Failure");
  });

  it("validates label goals and block intervals", async () => {
    expect(
      await Effect.runPromise(
        decodeProjectForm({
          name: " Guitar ",
          goalMinutes: "30",
          color: "#15803d",
        }),
      ),
    ).toEqual({
      name: "Guitar",
      notes: "",
      status: "todo",
      goalType: "minimum",
      goalMinutes: 30,
      weeklyGoalMinutes: 0,
      color: "#15803d",
    });
    for (const goalMinutes of ["-1", "1441", "1.5", "bad"])
      expect(
        (
          await Effect.runPromise(
            decodeProjectForm({
              name: "Work",
              goalMinutes,
              color: "#15803d",
            }).pipe(Effect.result),
          )
        )._tag,
      ).toBe("Failure");
    for (const [startTime, endTime] of [
      ["2026-02-30T09:00", "2026-03-01T10:00"],
      ["2026-01-01T10:00", "2026-01-01T09:00"],
      ["1", "2"],
    ])
      expect(
        (
          await Effect.runPromise(
            decodeBlockForm({ reference: "project:work", startTime, endTime }).pipe(
              Effect.result,
            ),
          )
        )._tag,
      ).toBe("Failure");
  });

  it("clips overnight blocks and running timers to the selected day", () => {
    const block = {
      id: "one",
      referenceId: "work",
      referenceType: "project" as const,
      startTime: new Date("2026-01-01T23:00").toISOString(),
      endTime: new Date("2026-01-02T01:00").toISOString(),
      notes: "",
    };
    const now = instantMillis(block.endTime);
    expect(blockMinutes(block, "2026-01-01", now)).toBe(60);
    expect(blockMinutes(block, "2026-01-02", now)).toBe(60);
    expect(blockMinutes(block, "2026-01-03", now)).toBe(0);
    expect(
      blockMinutes(
        { ...block, endTime: null },
        "2026-01-02",
        new Date("2026-01-02T02:00").getTime(),
      ),
    ).toBe(120);
    expect(dayRange("2026-01-01").end).toBe(dayRange("2026-01-02").start);
  });

  it("clips blocks in the configured timezone and handles daylight saving", () => {
    const timeZone = "America/New_York";
    const startTime = "2026-09-01T00:30:00.000Z";
    const endTime = "2026-09-01T01:00:00.000Z";
    const block = {
      id: "block",
      referenceId: "work",
      referenceType: "project" as const,
      startTime,
      endTime,
      notes: "",
    };
    expect(
      blockMinutes(block, "2026-08-31", Date.parse(endTime), timeZone),
    ).toBe(30);
    expect(
      blockMinutes(block, "2026-09-01", Date.parse(endTime), timeZone),
    ).toBe(0);
    const hours = (date: string) => {
      const { start, end } = dayRange(date, timeZone);
      return (end - start) / 3_600_000;
    };
    expect(hours("2026-03-08")).toBe(23);
    expect(hours("2026-11-01")).toBe(25);
  });

  it("validates weekly targets and clips totals at Monday week boundaries", async () => {
    const work = await Effect.runPromise(
      decodeProjectForm({
        name: "Work",
        goalMinutes: "0",
        weeklyGoalMinutes: "2400",
        color: "#15803d",
      }),
    );
    expect(work.weeklyGoalMinutes).toBe(2400);
    for (const weeklyGoalMinutes of ["-1", "10081", "1.5", "bad"]) {
      expect(
        (
          await Effect.runPromise(
            decodeProjectForm({
              name: "Work",
              goalMinutes: "0",
              weeklyGoalMinutes,
              color: "#15803d",
            }).pipe(Effect.result),
          )
        )._tag,
      ).toBe("Failure");
    }
    expect(weekDays("2026-01-04")).toEqual([
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-04",
    ]);
    const crossing = {
      id: "crossing",
      referenceId: "work",
      referenceType: "project" as const,
      startTime: new Date("2026-01-04T23:00").toISOString(),
      endTime: new Date("2026-01-05T01:00").toISOString(),
      notes: "",
    };
    const now = instantMillis(crossing.endTime);
    expect(weeklyMinutes([crossing], "2026-01-04", now)).toBe(60);
    expect(weeklyMinutes([crossing], "2026-01-05", now)).toBe(60);
    expect(
      weeklyMinutes(
        [{ ...crossing, endTime: null }],
        "2026-01-05",
        new Date("2026-01-05T02:00").getTime(),
      ),
    ).toBe(120);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  "timeline PostgreSQL integration",
  () => {
    it(
      "persists edits, rejects overlaps, and starts, stops, or cancels timers",
      () =>
        Effect.runPromise(
          Effect.gen(function* () {
            const timeline = yield* Timeline;
            const sql = yield* SqlClient.SqlClient;
            const name = `timeline-test-${crypto.randomUUID()}`;
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                yield* sql`DELETE FROM time_blocks WHERE label_id IN (SELECT id FROM projects WHERE title = ${name})`;
                yield* sql`DELETE FROM projects WHERE title = ${name}`;
              }).pipe(Effect.orDie),
            );
            yield* timeline.saveLabel({
              payload: {
                name,
                goalMinutes: 30,
                weeklyGoalMinutes: 0,
                color: "#15803d",
              },
            });
            const label = (yield* timeline.listLabels({})).find(
              (row) => row.name === name,
            )!;
            const localPayload = {
              referenceId: label.id,
              referenceType: "project" as const,
              startTime: "2019-01-02T09:00:00",
              endTime: "2019-01-02T10:00:00",
              notes: "Local time round trip",
            };
            yield* sql.withTransaction(
              Effect.gen(function* () {
                yield* sql`SET LOCAL TIME ZONE 'Pacific/Honolulu'`;
                yield* timeline.saveBlock({ payload: localPayload });
              }),
            );
            const localBlock = (yield* timeline.listBlocks({})).find(
              (row) => row.referenceId === label.id,
            )!;
            expect(localBlock.startTime).toBe(
              new Date(localPayload.startTime).toISOString(),
            );
            expect(localBlock.endTime).toBe(
              new Date(localPayload.endTime).toISOString(),
            );

            yield* sql.withTransaction(
              Effect.gen(function* () {
                yield* sql`SET LOCAL TIME ZONE 'Pacific/Honolulu'`;
                yield* timeline.saveBlock({
                  id: localBlock.id,
                  payload: {
                    ...localPayload,
                    startTime: "2019-02-02T09:00:00-05:00",
                    endTime: "2019-02-02T10:00:00-05:00",
                  },
                });
              }),
            );
            const editedLocalBlock = (yield* timeline.listBlocks({})).find(
              (row) => row.id === localBlock.id,
            )!;
            expect(editedLocalBlock.startTime).toBe("2019-02-02T14:00:00.000Z");
            expect(editedLocalBlock.endTime).toBe("2019-02-02T15:00:00.000Z");
            yield* timeline.saveBlock({
              id: localBlock.id,
              payload: {
                ...localPayload,
                startTime: "2099-01-01T09:00:00Z",
                endTime: "2099-01-01T10:30:00Z",
              },
            });
            const futureBlock = (yield* timeline.listBlocks({})).find(
              (row) => row.id === localBlock.id,
            )!;
            expect(futureBlock.startTime).toBe("2099-01-01T09:00:00.000Z");
            expect(futureBlock.endTime).toBe("2099-01-01T10:30:00.000Z");
            expect(
              (yield* timeline
                .saveBlock({
                  payload: {
                    ...localPayload,
                    startTime: "2099-01-01T10:00:00Z",
                    endTime: "2099-01-01T11:00:00Z",
                  },
                })
                .pipe(Effect.result))._tag,
            ).toBe("Failure");
            yield* timeline.removeBlock({ id: localBlock.id });
            const payload = {
              referenceId: label.id,
              referenceType: "project" as const,
              startTime: "2020-01-01T09:00:00Z",
              endTime: "2020-01-01T10:00:00Z",
              notes: "Practice",
            };
            yield* timeline.saveBlock({ payload });
            const block = (yield* timeline.listBlocks({})).find(
              (row) => row.referenceId === label.id,
            )!;
            expect(block.notes).toBe("Practice");
            expect(
              (yield* timeline.saveBlock({ payload }).pipe(Effect.result))._tag,
            ).toBe("Failure");
            yield* timeline.saveBlock({
              id: block.id,
              payload: { ...payload, endTime: "2020-01-01T11:00:00Z" },
            });
            yield* timeline.saveLabel({
              id: label.id,
              payload: {
                name,
                goalMinutes: 60,
                weeklyGoalMinutes: 2400,
                color: "#123456",
              },
            });
            expect(
              (yield* timeline.listLabels({})).find(
                (row) => row.id === label.id,
              )?.goalMinutes,
            ).toBe(60);
            expect(
              (yield* timeline.listLabels({})).find(
                (row) => row.id === label.id,
              )?.weeklyGoalMinutes,
            ).toBe(2400);
            yield* TestClock.setTime(instantMillis("2026-01-08T12:00:00Z"));
            yield* timeline.start({ referenceType: "project", referenceId: label.id });
            // Starting again at the same clock time preserves a positive duration.
            yield* timeline.start({ referenceType: "project", referenceId: label.id });
            const blocks = yield* timeline.listBlocks({});
            expect(blocks.filter((row) => row.endTime === null)).toHaveLength(
              1,
            );
            const running = blocks.find((row) => row.endTime === null)!;
            expect(running.startTime).toBe("2026-01-08T12:00:00.001Z");
            yield* TestClock.adjust("1 minute");
            yield* timeline.stop({ id: running.id });
            yield* TestClock.adjust("1 second");
            yield* timeline.stop({ id: running.id });
            yield* timeline.cancel({ id: running.id });
            expect(
              (yield* timeline.listBlocks({})).find(
                (row) => row.id === running.id,
              )?.endTime,
            ).toBe("2026-01-08T12:01:00.000Z");
            expect(
              (yield* timeline.listBlocks({})).filter(
                (row) => row.endTime === null,
              ),
            ).toHaveLength(0);
            yield* timeline.saveLabel({
              id: label.id,
              payload: {
                name,
                goalType: "maximum",
                goalMinutes: 0,
                weeklyGoalMinutes: 1,
                color: "#123456",
              },
            });
            expect(
              (yield* timeline.listLabels({})).find(
                (row) => row.id === label.id,
              )?.goalType,
            ).toBe("maximum");
            yield* TestClock.adjust("7 days");
            const now = yield* Clock.currentTimeMillis;
            const weekStart = dayRange(weekDays(localDay(now))[0]!).start;
            yield* timeline.saveBlock({
              payload: {
                referenceId: label.id,
                referenceType: "project",
                startTime: instantIso(weekStart),
                endTime: instantIso(weekStart + 60000),
                notes: "Maximum reached",
              },
            });
            const rejected = yield* timeline
              .start({ referenceType: "project", referenceId: label.id })
              .pipe(Effect.result);
            expect(rejected._tag).toBe("Failure");
            if (rejected._tag === "Failure")
              expect(rejected.failure.maximumReached).toBe(true);
            expect(
              (yield* timeline.listBlocks({})).filter(
                (row) => row.endTime === null,
              ),
            ).toHaveLength(0);
            yield* timeline.start({ referenceType: "project", referenceId: label.id, confirmMaximum: true });
            const [override] = yield* timeline.listBlocks({
              runningOnly: true,
            });
            expect(override).toMatchObject({ referenceType: "project", referenceId: label.id });
            yield* timeline.cancel({ id: override!.id });
            expect(
              (yield* timeline.listBlocks({})).some(
                (row) => row.id === override!.id,
              ),
            ).toBe(false);
            yield* timeline.removeLabel({ id: label.id });
            expect(
              (yield* timeline.listLabels({})).find(
                (row) => row.id === label.id,
              )?.archived,
            ).toBe(true);
            expect(
              (yield* timeline.listBlocks({})).some(
                (row) =>
                  row.referenceId === label.id && row.notes === "Maximum reached",
              ),
            ).toBe(true);
            const archivedStart = yield* timeline
              .start({ referenceType: "project", referenceId: label.id, confirmMaximum: true })
              .pipe(Effect.result);
            expect(archivedStart._tag).toBe("Failure");
            yield* timeline.removeBlock({ id: block.id });
            expect(
              (yield* timeline.listBlocks({})).some(
                (row) => row.id === block.id,
              ),
            ).toBe(false);
          }).pipe(
            Effect.scoped,
            Effect.provide(TestClock.layer()),
            Effect.provide(
              Timeline.baseLayer.pipe(
                Layer.provideMerge(DatabaseTest),
                Layer.provide(BunServices.layer),
              ),
            ),
          ),
        ),
      15000,
    );
  },
);
