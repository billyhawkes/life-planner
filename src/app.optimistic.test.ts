import { expect, it } from "@effect/vitest";
import { Query } from "effect/ui";
import { CreateHabit, DeleteHabit, HabitQuery, UpdateHabit } from "@/services/habits/client";
import { StartTimer, StopTimer, TimelineQuery } from "@/services/timeline/client";
import { CreateWorkout, UpdateWorkout, WorkoutQuery } from "@/services/workouts/client";

it("switches timers in both timeline scopes without losing the previous block", () => {
  const previous = {
    id: "previous", referenceType: "project" as const, referenceId: "reading",
    startTime: "2026-08-17T12:00:00.000Z", endTime: null, notes: "",
  };
  const timeline = { projects: [], blocks: [previous] };
  const start = StartTimer.make({ payload: { referenceType: "task", referenceId: "write" } });
  const all = Query.applyPatches(start.optimistic, TimelineQuery, { scope: "all" }, timeline);
  const running = Query.applyPatches(start.optimistic, TimelineQuery, { scope: "running" }, timeline);
  expect(running.blocks).toHaveLength(1);
  const current = running.blocks[0]!;
  expect(current).toMatchObject({ referenceId: "write", endTime: null });
  expect(all.blocks).toEqual([{ ...previous, endTime: current.startTime }, current]);
  const stop = StopTimer.make({ params: { id: current.id } });
  expect(Query.applyPatches(stop.optimistic, TimelineQuery, { scope: "running" }, running).blocks).toEqual([]);
  const stopped = Query.applyPatches(stop.optimistic, TimelineQuery, { scope: "all" }, all);
  expect(stopped.blocks[1]?.endTime).not.toBeNull();
});

it("applies habit start dates to the visible range and preserves completions across edits", () => {
  const range = { after: "2026-08-17", before: "2026-08-20" };
  const payload = { name: "Read", icon: "circle-check" as const, startDate: "2026-08-18", notes: "" };
  const create = CreateHabit.make({ payload });
  const rows = Query.applyPatches(create.optimistic, HabitQuery, range, []);
  expect(rows.map((row) => row.date)).toEqual(["2026-08-18", "2026-08-19"]);
  const params = { id: rows[0]!.habit.id };
  const edit = UpdateHabit.make({ params, payload: { ...payload, startDate: range.after } });
  const edited = Query.applyPatches(edit.optimistic, HabitQuery, range, [{ ...rows[0]!, completed: true }, rows[1]!]);
  expect(edited.map((row) => row.completed)).toEqual([false, true, false]);
  expect(Query.applyPatches(DeleteHabit.make({ params }).optimistic, HabitQuery, range, edited)).toEqual([]);
});

it("moves a workout edited by form and recalculates its end time in the planner time zone", () => {
  const range = { week: "2026-08-17", search: "", sort: "-startDate" };
  const create = CreateWorkout.make({ payload: {
    activityType: "Run", startDate: "2026-08-18T01:00:00.000Z", durationMinutes: 20, status: "planned",
  } });
  const days = Query.applyPatches(create.optimistic, WorkoutQuery, range, [
    { date: "2026-08-17", workouts: [] }, { date: "2026-08-18", workouts: [] },
  ]);
  const id = days[0]!.workouts[0]!.id;
  const edit = UpdateWorkout.make({ id, payload: { startDate: "2026-08-18T14:00:00.000Z", durationMinutes: 40 } });
  const edited = Query.applyPatches(edit.optimistic, WorkoutQuery, range, days);
  expect(edited[0]?.workouts).toEqual([]);
  expect(edited[1]?.workouts).toMatchObject([{ id, endDate: "2026-08-18T14:40:00.000Z" }]);
});
