import { Sortable } from "effect/ui/kit";
import { DateTime, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { CircleCheck, Dumbbell } from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import type { PlannerData } from "@/lib/planner-data";
import { Action, recordKey } from "@/lib/editor";
import { panel } from "@/components/panel";
import { instantMillis, PlannerDay } from "@/lib/planner-date";
import { TrackRecordDrag } from "@/components/record-dnd";
import { addRecord, createEditor, emptyRecords, type Options } from "./records";
import { taskList, taskPanel } from "@/services/tasks/client/components/task-panel";
import { habitList } from "@/services/habits/client/components/habit-list";
import { workoutList } from "@/services/workouts/client/components/workout-list";

type Day = PlannerData["days"][number];

export const recordDropDay = <Msg>(h: Html.H<Msg>, date: string) =>
  h.section
    .class(
      "data-[drop-active]:relative data-[drop-active]:after:pointer-events-none data-[drop-active]:after:absolute data-[drop-active]:after:inset-0 data-[drop-active]:after:z-10 data-[drop-active]:after:border-2 data-[drop-active]:after:border-ring",
    )
    .attr("data-day", date)
    .attr(Sortable.list, date);

const decodeDropDay = Schema.decodeUnknownOption(PlannerDay);

export const recordDragRegion = <Msg>(h: Html.H<Msg>, options: Options<Msg>) =>
  h.section
    .onMount(TrackRecordDrag({ disabled: options.busy, pending: options.pendingRecords }).pipe(Mount.map((event) => {
      if (options.busy || event._tag !== "Dropped" || event.from.list === event.to.list ||
        options.pendingRecords.includes(event.id))
        return Component.noop;
      const destination = decodeDropDay(event.to.list);
      const day = options.data.days.find(({ date }) => date === event.from.list);
      if (!day || destination._tag === "None") return Component.noop;
      const date = destination.value;
      const task = day.tasks.find(({ id }) => recordKey("task", id) === event.id);
      if (task) return options.act(Action.UpdateTask({ id: task.id, payload: { date } }));
      const workout = day.workouts.find(({ id }) => recordKey("workout", id) === event.id);
      if (workout) {
        const days = (instantMillis(date) - instantMillis(day.date)) / 86_400_000;
        const start = DateTime.makeZonedUnsafe(workout.startDate, { timeZone: options.timeZone });
        const startDate = DateTime.formatIso(DateTime.add(start, { days }));
        return options.act(Action.UpdateWorkout({ id: workout.id, payload: { startDate }, moveTo: date }));
      }
      return Component.noop;
    })));

export const dayPlan = <Msg>(
  h: Html.H<Msg>,
  item: Day,
  options: Options<Msg>,
  layout: "today" | "compact",
) => {
  const today = layout === "today";
  const compact = !today;
  const dayPanel = (
    kind: "habit" | "workout",
    hasItems: boolean,
    content: View.Content<Msg>,
  ) => {
    if (!today) return hasItems && content;
    const habit = kind === "habit";
    const title = habit ? "Habits" : "Workouts";
    const add = addRecord(
      h,
      options,
      createEditor(kind, item.date),
      habit ? "Add habit" : "Add workout",
      { primary: !hasItems },
    );
    return panel(
      h,
      title,
      hasItems
        ? content
        : emptyRecords(h, {
            icon: habit ? "circle-check" : "activity",
            title: habit ? "No habits scheduled" : "No workouts scheduled",
            description: habit
              ? "Add a habit to build into your routine."
              : "Plan a workout for this day.",
            action: add,
          }),
      { icon: habit ? CircleCheck : Dumbbell, action: hasItems ? add : undefined, slot: "today-records" },
    );
  };
  return h.div
    .class(
      today && "grid grid-cols-1 gap-4",
      compact && "flex min-w-0 flex-col",
    )
    .children(
      today && taskPanel(h, item.tasks, options, { date: item.date }),
      dayPanel(
        "habit",
        item.habits.length > 0,
        habitList(h, item.habits, options, today),
      ),
      compact && item.tasks.length > 0 && taskList(h, item.tasks, options, "small"),
      dayPanel(
        "workout",
        item.workouts.length > 0,
        workoutList(h, item.workouts, options, compact),
      ),
    );
};

export const todayPlan = <Msg>(
  h: Html.H<Msg>,
  date: string,
  options: Options<Msg>,
) => {
  const item = options.data.days.find((day) => day.date === date);
  return h.section
    .key(date)
    .attr("data-day", date)
    .attr("data-slot", "today-plan")
    .children(
      dayPlan(
        h,
        item ?? { date, tasks: [], habits: [], workouts: [] },
        options,
        "today",
      ),
    );
};
