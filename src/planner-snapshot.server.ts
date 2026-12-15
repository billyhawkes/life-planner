import { Clock, Effect } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { AppApi } from "@/api";
import type { PlannerSnapshot } from "@/planner-snapshot";
import { Habits } from "@/services/habits";
import type { HabitOccurrence } from "@/services/habits/schema";
import { Tasks } from "@/services/tasks";
import type { Task } from "@/services/tasks/schema";
import { Timeline } from "@/services/timeline";
import { selectedDay } from "@/services/timeline/helpers";
import type { Project, TimeBlock } from "@/services/timeline/schema";
import { Workouts } from "@/services/workouts";
import {
  dateKey,
  readOptions,
  type ViewOptions,
} from "@/services/workouts/helpers";
import type { Workout, WorkoutDay, WorkoutOverview } from "@/services/workouts/schema";

type PlannerDay = WorkoutDay & {
  readonly habits: ReadonlyArray<HabitOccurrence>;
  readonly tasks: ReadonlyArray<Task>;
};
type TimelineData = {
  readonly projects: readonly Project[];
  readonly blocks: readonly TimeBlock[];
};
type DashboardData =
  | { readonly view: "menu"; readonly timeline: TimelineData }
  | {
      readonly view: "dashboard" | "project";
      readonly tasks: ReadonlyArray<Task>;
      readonly timeline: TimelineData;
    }
  | {
      readonly view: "stats";
      readonly overview: WorkoutOverview;
      readonly recentWorkouts: readonly Workout[];
      readonly activityTypes: readonly string[];
      readonly timeline: TimelineData;
    }
  | {
      readonly view: "today" | "week" | "calendar";
      readonly days: ReadonlyArray<PlannerDay>;
      readonly timeline: TimelineData;
    };

const loadDashboard = Effect.fn("Planner.loadSnapshot")(function* (
  options: ViewOptions,
  today: string,
  projectId?: string,
) {
  const tracker = yield* Timeline;
  const timeline = {
    projects: yield* tracker.listProjects({}),
    blocks: yield* tracker.listBlocks({
      runningOnly: options.view === "calendar" || options.view === "menu" ||
        options.view === "project",
    }),
  };
  if (options.view === "menu")
    return { view: "menu", timeline } satisfies DashboardData;
  if (options.view === "stats") {
    const workouts = yield* Workouts;
    return {
      view: "stats",
      timeline,
      overview: yield* workouts.overview({
        activityType: options.activity,
        after:
          options.range === "all"
            ? undefined
            : new Date(
                Date.now() - Number(options.range) * 86400000,
              ).toISOString(),
      }),
      recentWorkouts: yield* workouts.list({ limit: 500 }),
      activityTypes: (yield* workouts.listActivityTypes({})).map(({ activityType }) => activityType),
    } satisfies DashboardData;
  }
  const tasks = yield* Tasks;
  if (options.view === "project")
    return {
      view: "project",
      tasks: projectId ? yield* tasks.list({ projectId }) : [],
      timeline,
    } satisfies DashboardData;
  const allTasks = yield* tasks.list({});
  const search = options.search.trim().toLowerCase();
  const matchesTask = (task: Task) =>
    `${task.title} ${task.notes}`.toLowerCase().includes(search);
  if (options.view === "dashboard") {
    return {
      view: "dashboard",
      tasks: allTasks.filter(matchesTask),
      timeline,
    } satisfies DashboardData;
  }
  const workouts = yield* Workouts;
  const schedule = yield* workouts.schedule({
    month: options.view === "calendar" ? options.month : undefined,
    week:
      options.view === "week"
        ? options.week
        : options.view === "today"
          ? today
          : undefined,
    search: options.search,
    sort: options.sort,
  });
  const days =
    options.view === "today"
      ? schedule.days.filter((day) => dateKey(day.date) === today)
      : schedule.days;
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last)
    return { view: options.view, days: [], timeline } satisfies DashboardData;

  const habits = yield* Habits;
  const end = new Date(last.date);
  end.setDate(end.getDate() + 1);
  const occurrences = yield* habits.schedule({
    after: dateKey(first.date),
    before: dateKey(end),
  });
  return {
    view: options.view,
    timeline,
    days: days.map((day) => {
      const date = dateKey(day.date);
      return {
        ...day,
        tasks: allTasks.filter(
          (task) => task.date === date && matchesTask(task),
        ),
        habits: occurrences.filter(
          (occurrence) =>
            occurrence.date === date &&
            `${occurrence.habit.name} ${occurrence.habit.notes} ${occurrence.completed ? "completed" : "planned"}`
              .toLowerCase()
              .includes(search),
        ),
      };
    }),
  } satisfies DashboardData;
});

export const plannerHandler = HttpApiBuilder.group(
  AppApi,
  "planner",
  (handlers) =>
    handlers.handle("snapshot", ({ query }) =>
      Effect.gen(function* () {
        const today = dateKey(new Date(yield* Clock.currentTimeMillis));
        const data = yield* loadDashboard(
          readOptions(query, today),
          selectedDay(query.day, today),
          query.projectId,
        );
        return {
          days:
            data.view === "today" ||
            data.view === "week" ||
            data.view === "calendar"
              ? data.days.map((day) => ({ ...day, date: dateKey(day.date) }))
              : [],
          tasks: data.view === "dashboard" || data.view === "project" ? data.tasks : [],
          projects: data.timeline.projects,
          blocks: data.timeline?.blocks ?? [],
          overview:
            data.view === "stats"
              ? {
                  ...data.overview,
                  currentPace: data.overview.currentPace ?? null,
                  recentWorkouts: data.recentWorkouts,
                  activityTypes: data.activityTypes,
                }
              : null,
        } satisfies PlannerSnapshot;
      }).pipe(Effect.mapError(() => new HttpApiError.InternalServerError({}))),
    ),
);
