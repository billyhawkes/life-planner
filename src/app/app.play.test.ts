import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { RunAssetUpload } from "@krak-stack/registry/assets/asset-input/html";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { Context, Effect, Layer, Ref, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { AppApi } from "@/api";
import { taskDragType, workoutDragType } from "@/components/records";
import type { PlannerData } from "./view-data";
import { MutateTask, TaskQuery } from "@/services/tasks/client";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { ImportWorkoutAsset } from "@/services/workouts/client/import-form";
import { App } from "./app";
import { PlannerRoute } from "@/router";
import { HabitQuery, MutateHabit } from "@/services/habits/client";
import { TimelineQuery, MutateTimeline, TimelineMutationError } from "@/services/timeline/client";
import { WorkoutQuery, WorkoutStatsQuery, MutateWorkout } from "@/services/workouts/client";
import { PlannerHttp } from "@/lib/api-client";
import { PlannerServices } from "./client";
import { Action, DeleteTarget, PlannerMutationError } from "./editor-state";

const monday = "2026-08-17";
const mondayNoon = Date.parse(`${monday}T12:00:00Z`);
const tuesday = adjacentDay(monday, 1);
const wednesday = adjacentDay(monday, 2);
const scheduledTaskDrag = { data: { [taskDragType]: "scheduled-task" } };
const taskZone = (date: string) => Locator.attr("data-day", date);
const dateTime = (day: string, time: string) =>
  new Date(`${day}T${time}-04:00`).toISOString();

const initial: PlannerData = {
  days: weekDays(monday).map((date) => ({
    date,
    tasks:
      date === monday
        ? [
            {
              id: "scheduled-task",
              title: "Plan the week",
              notes: "Review priorities",
              projectId: null,
              date,
              completed: false,
            },
          ]
        : [],
    workouts: [],
    habits: [
      {
        date,
        completed: date === monday,
        habit: {
          id: "read",
          name: "Read",
          icon: "book-open",
          startDate: monday,
          notes: "",
        },
      },
    ],
  })),
  tasks: [],
  projects: [
    {
      id: "focus",
      name: "Focus",
      status: "planned",
      notes: "",
      archived: false,
      goalType: "minimum",
      goalMinutes: 60,
      weeklyGoalMinutes: 300,
      color: "#327b68",
    },
    {
      id: "read-book",
      name: "Read a book",
      status: "active",
      notes: "Read every day",
      archived: false,
      goalType: "minimum",
      goalMinutes: 0,
      weeklyGoalMinutes: 0,
      color: "#327b68",
    },
  ],
  blocks: [
    {
      id: "block",
      labelId: "focus",
      notes: "Writing session",
      startTime: dateTime(monday, "10:00"),
      endTime: dateTime(monday, "11:00"),
    },
  ],
  overview: {
    completedCount: 2,
    distanceKilometres: 12,
    currentPace: 5,
    activityTypes: ["Running", "Swimming", "Tai Chi"],
    recentWorkouts: [
      {
        id: "planned-swim",
        activityType: "Swimming",
        status: "planned",
        startDate: dateTime(wednesday, "07:00"),
        endDate: dateTime(wednesday, "07:45"),
        durationMinutes: 45,
        sourceName: "Test",
        indoor: true,
      },
    ],
    trends: [
      {
        id: "first-run",
        activityType: "Running",
        status: "completed",
        startDate: dateTime(monday, "07:00"),
        endDate: dateTime(monday, "07:30"),
        durationMinutes: 30,
        distanceKilometres: 5,
        sourceName: "Test",
        indoor: false,
      },
      {
        id: "second-run",
        activityType: "Running",
        status: "completed",
        startDate: dateTime(tuesday, "07:00"),
        endDate: dateTime(tuesday, "07:35"),
        durationMinutes: 35,
        distanceKilometres: 7,
        sourceName: "Test",
        indoor: false,
      },
    ],
  },
};

class Fixture extends Context.Service<
  Fixture,
  {
    state: Ref.Ref<PlannerData>;
    actions: Ref.Ref<readonly Action[]>;
  }
>()("PlannerPlayFixture") {
  static readonly layer = Layer.effect(
    Fixture,
    Effect.gen(function* () {
      return {
        state: yield* Ref.make(initial),
        actions: yield* Ref.make<readonly Action[]>([]),
      };
    }),
  );
}

const fixtureMutation = Effect.map(
  Fixture,
  ({ actions, state }) =>
        (action: Action) =>
          Effect.gen(function* () {
            yield* Ref.update(actions, (previous) => [...previous, action]);
            if (action._tag === "Save" && action.editor.kind === "task") {
              const { fields, id } = action.editor;
              const date = fields.date || null;
              yield* Ref.update(state, (data) => {
                const previous = data.tasks
                  .concat(data.days.flatMap((day) => day.tasks))
                  .find((task) => task.id === id);
                const task = {
                  id: id ?? "task",
                  title: fields.title ?? "",
                  notes: fields.notes ?? "",
                  projectId: fields.projectId || null,
                  date,
                  completed: previous?.completed ?? false,
                };
                const days =
                  date && !data.days.some((day) => day.date === date)
                    ? [...data.days, { date, tasks: [], habits: [], workouts: [] }]
                    : data.days;
                return {
                  ...data,
                  tasks: [
                    ...data.tasks.filter((task) => task.id !== id),
                    ...(date ? [] : [task]),
                  ],
                  days: days.map((day) => ({
                    ...day,
                    tasks: [
                      ...day.tasks.filter((task) => task.id !== id),
                      ...(day.date === date ? [task] : []),
                    ],
                  })),
                };
              });
            }
            if (action._tag === "UpdateTask")
              yield* Ref.update(state, (data) => {
                const task = [...data.tasks, ...data.days.flatMap((day) => day.tasks)]
                  .find(({ id }) => id === action.id);
                if (!task) return data;
                const { title, date, notes, projectId, completed } = action.payload;
                const updated = {
                  ...task,
                  title: title ?? task.title,
                  date: date === undefined ? task.date : date,
                  notes: notes ?? task.notes,
                  projectId: projectId === undefined ? task.projectId : projectId,
                  completed: completed ?? task.completed,
                };
                const days = updated.date && !data.days.some(({ date }) => date === updated.date)
                  ? [...data.days, { date: updated.date, tasks: [], workouts: [], habits: [] }]
                  : data.days;
                return {
                  ...data,
                  tasks: [...data.tasks.filter(({ id }) => id !== task.id), ...(updated.date ? [] : [updated])],
                  days: days.map((day) => ({
                    ...day,
                    tasks: [...day.tasks.filter(({ id }) => id !== task.id), ...(day.date === updated.date ? [updated] : [])],
                  })),
                };
              });
            if (action._tag === "Save" && action.editor.kind === "project") {
              const { id, fields } = action.editor;
              const status: PlannerData["projects"][number]["status"] =
                fields.status === "achieved" ? "achieved" : "active";
              yield* Ref.update(state, (data) => ({
                ...data,
                projects: data.projects.map((project) =>
                  project.id === id
                    ? {
                        ...project,
                        status,
                      }
                    : project,
                ),
              }));
            }
            if (action._tag === "CompleteHabit")
              yield* Ref.update(state, (data) => ({
                ...data,
                days: data.days.map((day) =>
                  day.date === action.date
                    ? {
                        ...day,
                        habits: day.habits.map((occurrence) =>
                          occurrence.habit.id === action.id
                            ? { ...occurrence, completed: action.completed }
                            : occurrence,
                        ),
                      }
                    : day,
                ),
              }));
            if (action._tag === "UpdateWorkout")
              yield* Ref.update(state, (data) => {
                const source = data.days.find((day) => day.workouts.some(({ id }) => id === action.id));
                const workout = source?.workouts.find(({ id }) => id === action.id);
                if (!source || !workout) return data;
                const startDate = action.payload.startDate ?? workout.startDate;
                const target = action.payload.startDate ? startDate.slice(0, 10) : source.date;
                const updated = { ...workout, startDate, status: action.payload.status ?? workout.status };
                return {
                  ...data,
                  days: data.days.map((day) => ({
                    ...day,
                    workouts: [...day.workouts.filter(({ id }) => id !== workout.id), ...(day.date === target ? [updated] : [])],
                  })),
                };
              });
            if (action._tag === "Delete" && action.kind === "task") {
              const history = yield* Ref.get(actions);
              if (
                history.filter((previous) => previous._tag === "Delete")
                  .length === 1
              )
                return yield* new PlannerMutationError({
                  message: "Could not delete the task. Please try again.",
                });
              yield* Ref.update(state, (data) => ({
                ...data,
                tasks: data.tasks.filter(({ id }) => id !== action.id),
              }));
            }
             return "";
           }),
);

const TestServices = Layer.mergeAll(
  TimelineQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.map(({ projects, blocks }) => ({ projects, blocks }))),
  )),
  HabitQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.map(({ days }) => days.flatMap(({ habits }) => habits))),
  )),
  WorkoutStatsQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.flatMap(({ overview }) => overview ? Effect.succeed(overview) : Effect.fail("No stats"))),
  )),
  WorkoutQuery.toLayer(Effect.map(Fixture, ({ state }) => ({ month }) =>
    Ref.get(state).pipe(Effect.map(({ days }) => {
      if (!month) return days.map(({ date, workouts }) => ({ date, workouts }));
      const start = weekDays(`${month}-01`)[0]!;
      return Array.from({ length: 42 }, (_, index) => {
        const date = adjacentDay(start, index);
        return { date, workouts: days.find((day) => day.date === date)?.workouts ?? [] };
      });
    })),
  )),
  TaskQuery.toLayer(
    Effect.map(Fixture, ({ state }) => () =>
      Ref.get(state).pipe(Effect.map(({ tasks, days }) => [...tasks, ...days.flatMap((day) => day.tasks)])),
    ),
  ),
  MutateTimeline.toLayer(Effect.map(fixtureMutation, (run) => ({ action }) =>
    run(action._tag === "Save"
      ? Action.Save({ editor: { kind: action.kind, id: action.id, fields: action.fields } })
      : action._tag === "Start"
        ? Action.Start({ labelId: action.labelId, confirmMaximum: action.confirmMaximum ?? false })
        : action,
    ).pipe(
      Effect.mapError(({ message, maximumReached }) => new TimelineMutationError({ message, maximumReached })),
    ),
  )),
  MutateHabit.toLayer(Effect.map(fixtureMutation, (run) => ({ action }) =>
    run(action._tag === "Save"
      ? Action.Save({ editor: { kind: "habit", id: action.id, fields: action.fields } })
      : action._tag === "Delete" ? Action.Delete({ kind: "habit", id: action.id }) : action
    ).pipe(Effect.mapError(({ message }) => message)),
  )),
  MutateWorkout.toLayer(Effect.map(fixtureMutation, (run) => ({ action }) =>
    run(action._tag === "Save"
      ? Action.Save({ editor: { kind: "workout", id: action.id, fields: action.fields } })
      : action._tag === "Delete" ? Action.Delete({ kind: "workout", id: action.id }) : action
    ).pipe(Effect.mapError(({ message }) => message)),
  )),
  MutateTask.toLayer(
    Effect.map(fixtureMutation, (run) => ({ action }) =>
      run(
        action._tag === "Save"
          ? Action.Save({ editor: { kind: "task", id: action.id, fields: action.fields } })
          : action._tag === "Delete"
            ? Action.Delete({ kind: "task", id: action.id })
            : action,
      ).pipe(Effect.mapError(({ message }) => message)),
    ),
  ),
).pipe(Layer.provideMerge(Fixture.layer));

const TestWorkoutImport = Layer.mergeAll(
  assetLibraryLayer.pipe(
    Layer.provide(AssetsClient.layer({ baseUrl: "http://planner.test" })),
    Layer.provide(
      Layer.succeed(HttpClient.HttpClient, HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 404 }))),
      )),
    ),
  ),
  RunAssetUpload.toLayer(Effect.succeed(() => Stream.empty)),
  ImportWorkoutAsset.toLayer(Effect.succeed(() => Effect.void)),
);

const TestApp = (url: string) =>
  Layer.mergeAll(
    TestServices,
    Router.memory({ routes: PlannerRoute, url }),
    TestHost.layer(),
    TestWorkoutImport,
  );
const playApp = HtmlPlay.make(
  App,
  Router.props(PlannerRoute).pipe(
    Effect.map((props) => ({
      ...props,
      now: mondayNoon,
      timeZone: "America/New_York",
    })),
  ),
);
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

it.layer(TestApp("/workouts"), { buildPerTest: true })("Workouts", (it) => {
  it.effect(
    "shows the overview, activity select, and keyboard-accessible trends",
    () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play.expect(HtmlLocator.role("heading", { name: "Workouts" })).toExist();
        yield* play.expect(button("Import")).toExist();
        yield* play.expect(HtmlLocator.role("link", { name: "Menu" })).toBeAbsent();
        yield* play.expect(Locator.text("Workouts this week")).toExist();
        yield* play.expect(Locator.text("Distance this week")).toExist();
        yield* play.expect(Locator.text("Current running pace")).toExist();
        yield* play.expect(HtmlLocator.role("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
        for (const name of ["Overview", "Log", "Pace", "Distance", "Duration"]) {
          const tab = HtmlLocator.role("tab", { name, exact: true });
          yield* play.expect(Locator.inside(tab, Locator.tag("svg"))).toHaveAttribute("aria-hidden", "true");
        }
        yield* play.expect(HtmlLocator.role("heading", { name: "Recent workouts" })).toBeAbsent();
        const activity = HtmlLocator.role("combobox", { name: "Chart activity" });
        yield* play.expect(activity).toHaveText("Running");
        yield* play
          .expect(HtmlLocator.role("link", { name: "Timeline" }))
          .toBeAbsent();
        const chart = HtmlLocator.role("group", {
          name: "Pace across 2 sessions",
        });
        yield* play.keydown(chart, "Home");
        yield* play.expect(HtmlLocator.role("status")).toHaveText(/6:00 \/km/);
        yield* play.expect(HtmlLocator.role("tooltip")).toHaveText(/6:00 \/km/);
        yield* play.keydown(chart, "ArrowRight");
        yield* play.expect(HtmlLocator.role("status")).toHaveText(/5:00 \/km/);
        yield* play.expect(HtmlLocator.role("tooltip")).toHaveText(/5:00 \/km/);
        yield* play.keydown(chart, "Escape");
        yield* play.expect(HtmlLocator.role("tooltip")).toBeAbsent();
        const router = yield* Router.Router;
        yield* play.click(HtmlLocator.role("tab", { name: "Distance" }));
        expect(router.location().url).toBe("/workouts?metric=distance");
        yield* play
          .expect(
            HtmlLocator.role("group", { name: "Distance across 2 sessions" }),
          )
          .toExist();
        yield* play.click(
          HtmlLocator.role("combobox", { name: "Chart time range" }),
        );
        yield* play.click(HtmlLocator.role("option", { name: "90 days" }));
        expect(router.location().url).toContain("range=90");
        yield* play
          .expect(HtmlLocator.role("tab", { name: "Distance" }))
          .toHaveAttribute("aria-selected", "true");
        yield* play.click(activity);
        yield* play.expect(HtmlLocator.role("option", { name: "Yoga" })).toExist();
        yield* play.expect(HtmlLocator.role("option", { name: "Tai Chi" })).toExist();
        yield* play.click(HtmlLocator.role("option", { name: "Cycling" }));
        expect(router.location().url).toContain("activity=cycling");
        expect(router.location().url).toContain("range=90");
        expect(router.location().url).toContain("metric=distance");
        yield* play.expect(activity).toHaveText("Cycling");
        yield* play
          .expect(HtmlLocator.role("tab", { name: "Distance" }))
          .toHaveAttribute("aria-selected", "true");
        yield* play.click(HtmlLocator.role("tab", { name: "Log" }));
        yield* play.expect(HtmlLocator.role("heading", { name: "Recent workouts" })).toBeAbsent();
        yield* play.expect(HtmlLocator.role("cell", { name: "Swimming" })).toExist();
        yield* play.expect(HtmlLocator.role("cell", { name: "Planned" })).toExist();
        yield* play.expect(activity).toBeAbsent();
        yield* play.click(HtmlLocator.role("tab", { name: "Overview" }));
        yield* play.expect(activity).toHaveText("Cycling");
      }),
  );

  it.effect("charts duration for imported activities without distance", () =>
    Effect.gen(function* () {
      const { state } = yield* Fixture;
      yield* Ref.update(state, (data) => {
        const overview = data.overview;
        const workout = overview?.recentWorkouts[0];
        if (!overview || !workout) return data;
        return {
          ...data,
          overview: {
            ...overview,
            trends: [{ ...workout, activityType: "Tai Chi", status: "completed" as const }],
          },
        };
      });
      const router = yield* Router.Router;
      yield* router.navigate("/workouts?activity=Tai%20Chi");
      const play = yield* playApp;
      yield* play
        .expect(HtmlLocator.role("combobox", { name: "Chart activity" }))
        .toHaveText("Tai Chi");
      yield* play
        .expect(HtmlLocator.role("group", { name: "Duration across 1 session" }))
        .toExist();
    }),
  );
});
const dialog = (name: string) => HtmlLocator.role("dialog", { name });
const taskList = Locator.attr("data-slot", "task-list");
const grid = (day: string) =>
  HtmlLocator.role("region", { name: `Daily time grid for ${day}` });

class MutationTraffic extends Context.Service<
  MutationTraffic,
  Ref.Ref<{ timelineReads: number; taskReads: number; habitReads: number; workoutReads: number; writes: number }>
>()("MutationTraffic") {
  static readonly layer = Layer.effect(this, Ref.make({
    timelineReads: 0, taskReads: 0, habitReads: 0, workoutReads: 0, writes: 0,
  }));
}

const CommandTestClient = Layer.effect(
  PlannerHttp,
  Effect.gen(function* () {
    const traffic = yield* MutationTraffic;
    const completedHabit = yield* Ref.make(true);
    const habitAttempts = yield* Ref.make(0);
    const taskAttempts = yield* Ref.make(0);
    const completedTasks = yield* Ref.make<ReadonlySet<string>>(new Set());
    const inboxTask = {
      id: "inbox-task",
      title: "Send notes",
      date: null,
      notes: "",
      completed: false,
      projectId: null,
    };
    const scheduledTask = initial.days[0]!.tasks[0]!;
    const task = {
      id: "task",
      title: "Draft agenda",
      date: null,
      notes: "",
      completed: false,
      projectId: null,
    };
    const client = HttpClient.make((request, url) =>
      Effect.gen(function* () {
        const response = (body: unknown, status = 200) =>
          HttpClientResponse.fromWeb(request, Response.json(body, { status }));
        if (request.method === "GET" && url.pathname === "/api/timeline") {
          yield* Ref.update(traffic, (state) => ({
            ...state,
            timelineReads: state.timelineReads + 1,
          }));
          return response({ projects: [], blocks: [] });
        }
        if (request.method === "GET" && url.pathname === "/api/habits/schedule") {
          yield* Ref.update(traffic, (state) => ({ ...state, habitReads: state.habitReads + 1 }));
          const completed = yield* Ref.get(completedHabit);
          return response(initial.days.filter(({ date }) => date === monday)
            .flatMap(({ habits }) => habits.map((entry) => ({ ...entry, completed }))));
        }
        if (request.method === "GET" && url.pathname === "/api/workouts/schedule") {
          yield* Ref.update(traffic, (state) => ({ ...state, workoutReads: state.workoutReads + 1 }));
          return response([{ date: monday, workouts: [] }]);
        }
        if (request.method === "GET" && url.pathname === "/api/tasks") {
          const { writes } = yield* Ref.updateAndGet(traffic, (state) => ({
            ...state,
            taskReads: state.taskReads + 1,
          }));
          if ((yield* Ref.get(taskAttempts)) > 0) yield* Effect.sleep("1 second");
          const completedIds = yield* Ref.get(completedTasks);
          return response([
            completedIds.has(inboxTask.id)
              ? { ...inboxTask, completed: true, date: monday }
              : inboxTask,
            { ...scheduledTask, completed: completedIds.has(scheduledTask.id) },
            ...(writes >= 2 ? [task] : []),
          ]);
        }
        if (request.method === "PUT" && url.pathname === "/api/habits/read/completion") {
          const attempt = yield* Ref.updateAndGet(habitAttempts, (count) => count + 1);
          yield* Effect.sleep("1 second");
          if (attempt === 1) return response({}, 500);
          yield* Ref.set(completedHabit, false);
          return response({ date: monday, completed: false });
        }
        if (request.method === "PATCH") {
          const target = [inboxTask, scheduledTask].find(
            ({ id }) => url.pathname === `/api/tasks/${id}`,
          );
          if (target) {
            const attempt = yield* Ref.updateAndGet(taskAttempts, (count) => count + 1);
            yield* Effect.sleep("1 second");
            if (target.id === scheduledTask.id && attempt === 1) return response({}, 500);
            yield* Ref.update(completedTasks, (ids) => new Set([...ids, target.id]));
            return response({ ...target, completed: true, date: target.date ?? monday });
          }
        }
        if (request.method === "POST" && url.pathname === "/api/tasks") {
          const { writes } = yield* Ref.updateAndGet(traffic, (state) => ({
            ...state,
            writes: state.writes + 1,
          }));
          return writes === 1 ? response({}, 500) : response(task);
        }
        return response({}, 404);
      }),
    );
    return yield* HttpApiClient.make(AppApi, {
      baseUrl: "http://planner.test",
    }).pipe(Effect.provideService(HttpClient.HttpClient, client));
  }),
);

it.layer(
  Layer.mergeAll(
    PlannerServices.pipe(
      Layer.provide(CommandTestClient),
    ),
    Router.memory({ routes: PlannerRoute, url: "/" }),
    TestHost.layer(),
    TestWorkoutImport,
  ).pipe(Layer.provideMerge(MutationTraffic.layer)),
  { buildPerTest: true },
)("Planner HTTP commands", (it) => {
  it("accepts project deletes and rejects unsupported kinds", () => {
    expect(Schema.is(DeleteTarget)({ kind: "project", id: "focus" })).toBe(true);
    expect(
      Schema.is(Action)({ _tag: "Delete", kind: "timer", id: "focus" }),
    ).toBe(false);
  });

  it.effect("refreshes only tasks after creating a task", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const traffic = yield* MutationTraffic;
      const submit = play.fire(
        HtmlLocator.role("form", { name: "Add task form" }),
        "submit",
        {
          fields: { title: "Draft agenda", notes: "", date: "" },
          entries: [
            ["title", "Draft agenda"],
            ["notes", ""],
            ["date", ""],
          ],
        },
      );
      yield* play.click(button("Create"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Task" }));
      yield* submit;
      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/could not be saved/);
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, writes: 1 });
      yield* submit;
      yield* play.expect(button("Draft agenda")).toExist();
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, writes: 2 });
    }),
  );

  it.effect("updates habit completion immediately and rolls back a failed save", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      const play = yield* playApp;
      const checkbox = HtmlLocator.role("checkbox", { name: "Complete Read" });
      const taskCheckbox = HtmlLocator.role("checkbox", {
        name: "Complete Plan the week",
      });
      yield* play.expect(Locator.and(checkbox, Locator.className("size-6"))).toExist();
      yield* play.expect(Locator.and(taskCheckbox, Locator.className("size-6"))).toExist();
      yield* play
        .expect(Locator.inside(taskCheckbox, Locator.className("data-[unchecked]:hidden")))
        .toExist();
      yield* play.expect(Locator.inside(checkbox, Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(button("Read"), Locator.tag("svg"))).toBeAbsent();
      yield* play.expect(checkbox).toBeChecked();
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.expect(checkbox).toBeDisabled();
      yield* play.expect(taskCheckbox).toBeDisabled(false);
      yield* TestClock.adjust("1 second");
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);
      yield* play.expect(checkbox).toBeChecked();
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked(false);
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeChecked(false);
    }),
  );

  it.effect("updates scheduled task completion immediately and keeps it through refresh", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      const play = yield* playApp;
      const traffic = yield* MutationTraffic;
      const before = yield* Ref.get(traffic);
      const checkbox = HtmlLocator.role("checkbox", { name: "Complete Plan the week" });
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked();
      yield* play.expect(checkbox).toBeDisabled();
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);

      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked();
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeDisabled(false);
      yield* play.expect(checkbox).toBeChecked();
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeChecked();
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent();
      const { taskReads, ...otherTraffic } = yield* Ref.get(traffic);
      expect(taskReads).toBeGreaterThan(before.taskReads);
      expect(otherTraffic).toEqual({
        timelineReads: before.timelineReads,
        habitReads: before.habitReads,
        workoutReads: before.workoutReads,
        writes: before.writes,
      });
    }),
  );

  it.effect("keeps an inbox task checked until the server moves it out of the inbox", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const play = yield* playApp;
      const traffic = yield* MutationTraffic;
      const checkbox = HtmlLocator.role("checkbox", { name: "Complete Send notes" });
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked();
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeChecked();
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeAbsent();
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, taskReads: 2 });

      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      yield* play.expect(checkbox).toBeChecked();
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, taskReads: 2 });
    }),
  );
});

it.layer(TestApp("/"), { buildPerTest: true })("Planner", (it) => {
  it.effect("shows the planner icon in the sidebar home link", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play
        .expect(
          Locator.inside(
            HtmlLocator.role("link", { name: "Life Planner" }),
            Locator.attr("data-slot", "app-brand-image"),
          ),
        )
        .toHaveAttribute("src", "/icon.svg");
    }),
  );
  it.effect("uses a single project editor for status and time targets", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const projects = HtmlLocator.role("region", { name: "Projects" });
      yield* play.expect(Locator.inside(projects, HtmlLocator.role("link", { name: "Read a book" })))
        .toHaveAttribute("href", "/projects/read-book");
      yield* play.expect(Locator.inside(projects, HtmlLocator.role("link", { name: "Focus" })))
        .toHaveAttribute("href", "/projects/focus");
      yield* play.expect(button("Start timer for Read a book")).toExist();
      yield* play.click(Locator.inside(projects, button("Add project")));
      yield* play.expect(dialog("Add project")).toExist();
      yield* play.expect(HtmlLocator.label("Name")).toExist();
      const settings = button("Additional settings");
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "false");
      yield* play.click(settings);
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "true");
      for (const field of ["Color", "Daily target (minutes)", "Weekly target (minutes)"]) {
        yield* play.expect(HtmlLocator.label(field)).toExist();
      }
      yield* play.expect(HtmlLocator.role("combobox", { name: "Target type" })).toExist();
      yield* play.click(settings);
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "false");
      const status = HtmlLocator.role("combobox", { name: "Status" });
      const statusIcon = Locator.attr("data-slot", "project-status-icon");
      yield* play.expect(Locator.inside(status, statusIcon)).toExist();
      yield* play.click(status);
      for (const name of ["Not started", "In progress", "Achieved"]) {
        yield* play.expect(
          Locator.inside(HtmlLocator.role("option", { name }), statusIcon),
        ).toExist();
      }
      yield* play.click(HtmlLocator.role("option", { name: "Not started" }));
      yield* play.click(button("Close"));
      yield* router.navigate("/projects/read-book");
      yield* play.click(button("Edit project"));
      yield* play.expect(dialog("Edit project")).toExist();
      yield* play.click(HtmlLocator.role("combobox", { name: "Status" }));
      yield* play.click(HtmlLocator.role("option", { name: "Achieved" }));
      yield* play.click(button("Save"));
      yield* play.expect(dialog("Edit project")).toBeAbsent();
      yield* play.click(button("Edit project"));
      yield* play.expect(HtmlLocator.role("combobox", { name: "Status" })).toHaveText(/Achieved/);
    }),
  );
  it.effect(
    "shows one weekly progress bar and starts a timer without leaving the project list",
    () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play
          .expect(
            HtmlLocator.role("progressbar", { name: "Focus weekly target" }),
          )
          .toExist();
        yield* play
          .expect(HtmlLocator.role("progressbar", { name: "Focus daily target" }))
          .toBeAbsent();
        yield* play.click(button("Start timer for Focus"));
        yield* play.expect(HtmlLocator.role("region", { name: "Projects" })).toExist();
        yield* play.expect(dialog("Edit project")).toBeAbsent();
        const { actions } = yield* Fixture;
        expect((yield* Ref.get(actions)).at(-1)).toEqual(
          Action.Start({ labelId: "focus", confirmMaximum: false }),
        );
      }),
  );
  it.effect("opens a project's task list and preselects the project for new tasks", () =>
    Effect.gen(function* () {
      const { state } = yield* Fixture;
      const task = { id: "outline", title: "Write outline", date: monday, notes: "", completed: false };
      yield* Ref.update(state, (data) => ({
        ...data,
        tasks: [
          { ...task, projectId: "focus" },
          { ...task, id: "unrelated", title: "Unrelated task", projectId: "read-book" },
        ],
      }));
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* router.navigate("/projects/focus");
      yield* play.expect(HtmlLocator.role("heading", { name: "Focus" })).toExist();
      const tasks = HtmlLocator.role("region", { name: "Tasks" });
      const scheduled = Locator.inside(tasks, button("Write outline"));
      yield* play
        .expect(Locator.inside(scheduled, Locator.attr("datetime", monday)))
        .toHaveText("Aug 17, 2026");
      yield* play.expect(button("Unrelated task")).toBeAbsent();
      yield* play.click(Locator.inside(tasks, button("Add task")));
      yield* play.expect(HtmlLocator.role("combobox", { name: "Project" })).toHaveText("Focus");
      yield* play.fire(HtmlLocator.role("form", { name: "Add task form" }), "submit", {
        fields: { title: "Review outline", date: "", notes: "", projectId: "focus" },
        entries: [["title", "Review outline"], ["date", ""], ["notes", ""], ["projectId", "focus"]],
      });
      const unscheduled = Locator.inside(tasks, button("Review outline"));
      yield* play.expect(unscheduled).toExist();
      yield* play.expect(Locator.inside(unscheduled, Locator.tag("time"))).toBeAbsent();
    }),
  );
  it.effect("creates, checks off, and deletes a task using the editor", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const { actions } = yield* Fixture;
      yield* play.expect(Locator.text("Your inbox is empty")).toExist();
      yield* play.expect(button("Start timer")).toBeAbsent();
      yield* play.expect(HtmlLocator.role("searchbox")).toBeAbsent();
      yield* play.click(
        Locator.inside(
          HtmlLocator.role("region", { name: "Inbox" }),
          button("Add task"),
        ),
      );
      yield* play.expect(dialog("Add task")).toExist();
      yield* play.expect(HtmlLocator.label("Scheduled date")).toHaveValue("");
      const projectSelect = HtmlLocator.role("combobox", { name: "Project" });
      yield* play.expect(projectSelect).toHaveText(/No project/);
      yield* play.click(projectSelect);
      yield* play.click(HtmlLocator.role("option", { name: "Focus" }));
      yield* play.expect(projectSelect).toHaveText(/Focus/);
      // HtmlPlay supplies the native submit payload explicitly.
      yield* play.fire(
        HtmlLocator.role("form", { name: "Add task form" }),
        "submit",
        {
          fields: { title: "Draft agenda", notes: "", date: "", projectId: "focus" },
          entries: [
            ["title", "Draft agenda"],
            ["notes", ""],
            ["date", ""],
            ["projectId", "focus"],
          ],
        },
      );
      yield* play.expect(dialog("Add task")).toBeAbsent();
      yield* play.expect(button("Draft agenda")).toExist();
      expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
        _tag: "Save",
        editor: { kind: "task", fields: { title: "Draft agenda", projectId: "focus" } },
      });

      const checkbox = Locator.inside(
        taskList,
        HtmlLocator.role("checkbox", { name: "Complete Draft agenda" }),
      );
      const edit = Locator.inside(taskList, button("Draft agenda"));
      const remove = Locator.inside(
        taskList,
        button("Delete task: Draft agenda"),
      );
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "false");
      yield* play.expect(remove).toBeAbsent();
      yield* play.expect(Locator.inside(edit, Locator.text("Focus"))).toExist();
      yield* play.click(edit);
      yield* play.expect(dialog("Edit task")).toExist();
      yield* play.expect(projectSelect).toHaveText(/Focus/);
      yield* play.click(button("Close"));
      yield* play.click(checkbox);
      yield* play
        .expect(HtmlLocator.role("checkbox", { name: "Complete Draft agenda" }))
        .toHaveAttribute("aria-checked", "true");
      yield* play.expect(dialog("Edit task")).toBeAbsent();
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.UpdateTask({ id: "task", payload: { completed: true } }),
      );
      yield* play.click(edit);
      yield* play.click(projectSelect);
      yield* play.click(HtmlLocator.role("option", { name: "No project" }));
      yield* play.expect(projectSelect).toHaveText(/No project/);
      yield* play.fire(HtmlLocator.role("form", { name: "Edit task form" }), "submit", {
        fields: { title: "Draft agenda", notes: "", date: "", projectId: "no-project" },
        entries: [["title", "Draft agenda"], ["notes", ""], ["date", ""], ["projectId", "no-project"]],
      });
      yield* play.expect(Locator.inside(edit, Locator.text("Focus"))).toBeAbsent();
      yield* play.click(edit);
      const editorDelete = Locator.inside(dialog("Edit task"), button("Delete"));
      yield* play.click(editorDelete);
      const confirmation = HtmlLocator.role("alertdialog", {
        name: "Delete this item?",
      });
      yield* play.expect(confirmation).toExist();
      yield* play.click(Locator.inside(confirmation, button("Close")));
      yield* play.expect(confirmation).toBeAbsent();
      expect(
        (yield* Ref.get(actions)).some(({ _tag }) => _tag === "Delete"),
      ).toBe(false);

      yield* play.click(editorDelete);
      const confirm = Locator.inside(
        confirmation,
        button("Delete permanently"),
      );
      yield* play.click(confirm);
      yield* play
        .expect(Locator.inside(confirmation, HtmlLocator.role("alert")))
        .toHaveText(/Please try again/);
      yield* play.click(confirm);
      yield* play.expect(confirmation).toBeAbsent();
      yield* play.expect(button("Draft agenda")).toBeAbsent();
    }),
  );

  it.effect("marks the active navigation link and restores it on Back", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play
        .expect(Locator.attr("aria-current", "page"))
        .toHaveText("Dashboard");
      yield* router.navigate("/calendar?month=2026-08");
      yield* play
        .expect(HtmlLocator.role("region", { name: "Month calendar" }))
        .toExist();
      yield* play
        .expect(Locator.attr("aria-current", "page"))
        .toHaveText("Calendar");
      yield* play
        .expect(HtmlLocator.role("link", { name: "Next month" }))
        .toHaveAttribute("href", "/calendar?month=2026-09");
      yield* router.navigate("/calendar?month=2026-09");
      expect(router.location().url).toBe("/calendar?month=2026-09");
      yield* router.back;
      expect(router.location().url).toBe("/calendar?month=2026-08");
      yield* router.back;
      yield* play
        .expect(Locator.attr("aria-current", "page"))
        .toHaveText("Dashboard");
    }),
  );

  it.effect("updates the selected theme from the sidebar toolbar", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const system = HtmlLocator.role("menuitemradio", { name: "System" });
      const dark = HtmlLocator.role("menuitemradio", { name: "Dark" });
      yield* play.click(button("Switch theme"));
      yield* play.expect(system).toHaveAttribute("aria-checked", "true");
      yield* play.click(dark);
      yield* play.expect(dark).toBeAbsent();
      yield* play.click(button("Switch theme"));
      yield* play.expect(dark).toHaveAttribute("aria-checked", "true");
    }),
  );
});

const playDay = TestClock.setTime(mondayNoon).pipe(Effect.andThen(playApp));

for (const route of ["/calendar?month=2026-08", `/week?week=${monday}`]) {
  it.layer(TestApp(route), { buildPerTest: true })(route, (it) => {
    it.effect("shows compact workout rows that open the editor", () =>
      Effect.gen(function* () {
        const { state } = yield* Fixture;
        yield* Ref.update(state, (data) => ({
          ...data,
          days: data.days.map((day) => ({
            ...day,
            workouts:
              day.date === monday
                ? (data.overview?.trends.slice(0, 1) ?? [])
                : day.date === wednesday
                  ? (data.overview?.recentWorkouts ?? [])
                  : day.workouts,
          })),
        }));
        const play = yield* playDay;
        const run = Locator.inside(taskZone(monday), button("Running"));
        yield* play
          .expect(
            Locator.inside(
              taskZone(wednesday),
              button("Swimming"),
            ),
          )
          .toExist();
        const completion = (date: string, activity: string) =>
          Locator.inside(
            taskZone(date),
            HtmlLocator.role("checkbox", { name: `Complete ${activity}` }),
          );
        yield* play.expect(completion(monday, "Running")).toBeChecked();
        const swim = completion(wednesday, "Swimming");
        yield* play.expect(swim).toBeChecked(false);
        yield* play.click(swim);
        yield* play.expect(swim).toBeChecked();
        yield* play.expect(dialog("Edit workout")).toBeAbsent();
        yield* play.click(run);
        yield* play
          .expect(
            Locator.inside(
              dialog("Edit workout"),
              HtmlLocator.role("combobox", { name: "Activity" }),
            ),
          )
          .toHaveText(/Running/);
        yield* play.click(HtmlLocator.role("combobox", { name: "Activity" }));
        yield* play.click(HtmlLocator.role("option", { name: "Yoga" }));
        yield* play
          .expect(HtmlLocator.role("combobox", { name: "Activity" }))
          .toHaveText(/Yoga/);
        yield* play.click(button("Close"));
        yield* play.drop(taskZone(tuesday), {
          data: { [workoutDragType]: "first-run" },
        });
        yield* play.expect(run).toBeAbsent();
        yield* play.expect(Locator.inside(taskZone(tuesday), button("Running"))).toExist();
        const { actions } = yield* Fixture;
        expect((yield* Ref.get(actions)).at(-1)).toEqual(
          Action.UpdateWorkout({ id: "first-run", payload: { startDate: dateTime(tuesday, "07:00") } }),
        );
      }),
    );
  });
}

it.layer(TestApp("/calendar?month=2026-08"), { buildPerTest: true })(
  "Calendar",
  (it) => {
    it.effect("keeps the year and labels the current and adjacent months", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const router = yield* Router.Router;
        yield* play
          .expect(HtmlLocator.role("heading", { name: "August 2026" }))
          .toExist();
        yield* play.expect(Locator.text("This Month")).toExist();
        yield* router.navigate("/calendar?month=2026-07");
        yield* play.expect(Locator.text("Last Month")).toExist();
        yield* router.navigate("/calendar?month=2026-09");
        yield* play.expect(Locator.text("Next Month")).toExist();
      }),
    );

    it.effect("reschedules a task by dropping it on an empty calendar day", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const target = taskZone("2026-08-25");
        yield* play.expect(target).toExist();
        yield* play.drop(
          Locator.inside(target, Locator.attr("datetime", "2026-08-25")),
          scheduledTaskDrag,
        );
        yield* play
          .expect(Locator.inside(target, button("Plan the week")))
          .toExist();
        yield* play
          .expect(Locator.inside(taskZone(monday), button("Plan the week")))
          .toBeAbsent();
      }),
    );

    it.effect("creates items for an empty calendar day", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const create = button("Create for Tuesday, August 25, 2026");
        yield* play.click(create);
        yield* play
          .expect(HtmlLocator.role("menuitem", { name: "Project" }))
          .toBeAbsent();
        yield* play.click(HtmlLocator.role("menuitem", { name: "Task" }));
        yield* play
          .expect(
            Locator.inside(dialog("Add task"), HtmlLocator.label("Scheduled date")),
          )
          .toHaveValue("2026-08-25");
        yield* play.click(button("Close"));
        yield* play.click(create);
        yield* play.click(HtmlLocator.role("menuitem", { name: "Workout" }));
        yield* play
          .expect(
            Locator.inside(dialog("Add workout"), HtmlLocator.label("Start")),
          )
          .toHaveValue("2026-08-25T08:00");
      }),
    );

    it.effect(
      "shows interactive day plans and creates items from the header",
      () =>
        Effect.gen(function* () {
          const play = yield* playApp;
          const day = Locator.attr("data-day", monday);
          yield* play
            .expect(Locator.attr("data-slot", "today-plan"))
            .toBeAbsent();
          yield* play
            .expect(
              Locator.inside(
                day,
                HtmlLocator.role("checkbox", { name: "Complete Read" }),
              ),
            )
            .toBeChecked();
          yield* play.click(Locator.inside(day, button("Plan the week")));
          yield* play.expect(dialog("Edit task")).toExist();
          yield* play.click(button("Close"));
          yield* play.click(button("Create"));
          yield* play.click(HtmlLocator.role("menuitem", { name: "Task" }));
          yield* play.expect(dialog("Add task")).toExist();
          yield* play
            .expect(HtmlLocator.label("Scheduled date"))
            .toHaveValue("2026-08-01");
          yield* play.click(button("Close"));
          yield* play.click(button("Create"));
          yield* play.click(HtmlLocator.role("menuitem", { name: "Time" }));
          yield* play.expect(dialog("Add time block")).toExist();
          yield* play
            .expect(HtmlLocator.label("Start"))
            .toHaveValue("2026-08-01T09:00");
        }),
    );
  },
);

it.layer(TestApp("/day"), { buildPerTest: true })(
  "Day view",
  (it) => {
    it.effect("opens on today and lets you browse the adjacent days", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const router = yield* Router.Router;
        const sunday = adjacentDay(monday, -1);
        const previous = HtmlLocator.role("link", { name: "Previous day" });
        const next = HtmlLocator.role("link", { name: "Next day" });
        yield* play
          .expect(Locator.attr("aria-current", "page"))
          .toHaveText("Day");
        yield* play.expect(grid(monday)).toExist();
        yield* play
          .expect(HtmlLocator.role("heading", { name: "Monday, Aug 17" }))
          .toExist();
        yield* play.expect(Locator.text("Today")).toExist();
        yield* play.expect(previous).toHaveAttribute("href", `/day?day=${sunday}`);
        yield* play.expect(next).toHaveAttribute("href", `/day?day=${tuesday}`);
        yield* router.navigate(`/day?day=${sunday}`);
        yield* play.expect(grid(sunday)).toExist();
        yield* play.expect(Locator.text("Yesterday")).toExist();
        yield* play.expect(next).toHaveAttribute("href", `/day?day=${monday}`);
        yield* router.navigate(`/day?day=${tuesday}`);
        yield* play.expect(grid(tuesday)).toExist();
        yield* play.expect(Locator.text("Tomorrow")).toExist();
        yield* play.expect(grid(monday)).toBeAbsent();
        yield* play.expect(previous).toHaveAttribute("href", `/day?day=${monday}`);
        yield* play.click(button("Add task"));
        yield* play.expect(HtmlLocator.label("Scheduled date")).toHaveValue(tuesday);
      }),
    );

    it.effect("prefills habit and workout dates from the viewed day", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        for (const [name, field, value] of [
          ["Add habit", "Start date", monday],
          ["Add workout", "Start", `${monday}T08:00`],
        ]) {
          yield* play.click(button(name));
          yield* play
            .expect(Locator.inside(dialog(name), HtmlLocator.label(field)))
            .toHaveValue(value);
          yield* play.click(Locator.inside(dialog(name), button("Close")));
        }
      }),
    );

    it.effect("opens the searchable habit icon picker with a default icon", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        yield* play.click(button("Add habit"));
        const editor = dialog("Add habit");
        yield* play
          .expect(Locator.inside(editor, Locator.attr("name", "icon")))
          .toHaveAttribute("value", "circle-check");
        yield* play.click(
          Locator.inside(
            editor,
            HtmlLocator.role("combobox", { name: "Choose habit icon" }),
          ),
        );
        yield* play
          .expect(Locator.attr("placeholder", "Search icons"))
          .toExist();
      }),
    );

    it.effect(
      "opens habit editing from the row without changing completion",
      () =>
        Effect.gen(function* () {
          const play = yield* playDay;
          const day = Locator.attr("data-day", monday);
          const row = Locator.inside(day, Locator.attr("data-habit", "Read"));
          const checkbox = Locator.inside(
            row,
            HtmlLocator.role("checkbox", { name: "Complete Read" }),
          );
          yield* play.expect(checkbox).toBeChecked();
          yield* play.click(Locator.inside(row, button("Read")));
          yield* play.expect(dialog("Edit habit")).toExist();
          yield* play.click(button("Close"));
          yield* play.expect(checkbox).toBeChecked();
          yield* play.keydown(row, "ContextMenu");
          yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
          yield* play.expect(dialog("Edit habit")).toExist();
          yield* play.click(button("Close"));
          yield* play.click(checkbox);
          yield* play.expect(checkbox).toBeChecked(false);
          yield* play.expect(dialog("Edit habit")).toBeAbsent();
        }),
    );

    it.effect(
      "shows separate Tasks and Habits cards without an enclosing day card",
      () =>
        Effect.gen(function* () {
          const play = yield* playDay;
          const day = Locator.attr("data-day", monday);
          yield* play.expect(day).toHaveAttribute("data-slot", "today-plan");
          const cards = Locator.inside(
            day,
            Locator.attr("data-slot", "today-records"),
          );
          for (const name of ["Tasks", "Habits"]) {
            yield* play
              .expect(
                Locator.inside(cards, HtmlLocator.role("heading", { name })),
              )
              .toExist();
          }
          yield* play.expect(Locator.inside(cards, cards)).toBeAbsent();
          const taskRow = Locator.inside(taskList, Locator.tag("li"));
          yield* play
            .expect(
              Locator.inside(
                taskRow,
                HtmlLocator.role("checkbox", {
                  name: "Complete Plan the week",
                }),
              ),
            )
            .toExist();
          yield* play
            .expect(Locator.inside(taskRow, button("Plan the week")))
            .toHaveText(/Plan the week.*Review priorities/);
          yield* play
            .expect(Locator.inside(taskRow, Locator.attr("datetime", monday)))
            .toBeAbsent();
          yield* play
            .expect(
               Locator.inside(taskRow, button("Delete task: Plan the week")),
             )
            .toBeAbsent();
        }),
    );
  },
);

it.layer(TestApp(`/week?week=${monday}`), { buildPerTest: true })(
  "Week timeline",
  (it) => {
    it.effect("prefills the date from the selected weekday's create menu", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const createTuesday = button("Create for Tuesday, August 18, 2026");
        const createWednesday = button("Create for Wednesday, August 19, 2026");
        yield* play.click(createTuesday);
        yield* play
          .expect(createWednesday)
          .toHaveAttribute("aria-expanded", "false");
        yield* play.click(HtmlLocator.role("menuitem", { name: "Habit" }));
        yield* play
          .expect(
            Locator.inside(dialog("Add habit"), HtmlLocator.label("Start date")),
          )
          .toHaveValue(tuesday);
        yield* play.click(button("Close"));
        yield* play.click(createWednesday);
        yield* play.click(HtmlLocator.role("menuitem", { name: "Time" }));
        yield* play
          .expect(
            Locator.inside(dialog("Add time block"), HtmlLocator.label("Start")),
          )
          .toHaveValue(`${wednesday}T09:00`);
      }),
    );

    it.effect("labels the current and adjacent weeks without a year", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const router = yield* Router.Router;
        yield* play
          .expect(HtmlLocator.role("heading", { name: /^Aug 17\s*–\s*23$/ }))
          .toExist();
        yield* play.expect(Locator.text("This Week")).toExist();
        yield* router.navigate(`/week?week=${adjacentDay(monday, -7)}`);
        yield* play.expect(Locator.text("Last Week")).toExist();
        yield* router.navigate(`/week?week=${adjacentDay(monday, 7)}`);
        yield* play.expect(Locator.text("Next Week")).toExist();
      }),
    );

    it.effect("moves tasks across days and ignores drops on their own day", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        yield* play
          .expect(
            Locator.inside(taskZone(monday), Locator.attr("draggable", "true")),
          )
          .toExist();
        yield* play.drop(taskZone(monday), scheduledTaskDrag);
        yield* play.expectIgnored();
        expect(yield* Ref.get(actions)).toEqual([]);
        yield* play.drop(grid(tuesday), scheduledTaskDrag);
        yield* play
          .expect(Locator.inside(taskZone(tuesday), button("Plan the week")))
          .toExist();
        yield* play
          .expect(Locator.inside(taskZone(monday), button("Plan the week")))
          .toBeAbsent();
        expect((yield* Ref.get(actions)).at(-1)).toEqual(
          Action.UpdateTask({ id: "scheduled-task", payload: { date: tuesday } }),
        );
      }),
    );

    it.effect("shows tasks below habits in each day", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play
          .expect(Locator.attr("data-day", monday))
          .toHaveText(/Read.*Plan the week/s);
      }),
    );

    it.effect(
      "renders all seven days and prefills the editor from a time slot",
      () =>
        Effect.gen(function* () {
          const play = yield* playApp;
          for (const date of [17, 18, 19, 20, 21, 22, 23])
            yield* play.expect(grid(`2026-08-${date}`)).toExist();
          yield* play.click(button(`Add time at 09:00 on ${monday}`));
          yield* play.expect(dialog("Add time block")).toExist();
          yield* play
            .expect(HtmlLocator.label("Start"))
            .toHaveValue(`${monday}T09:00`);
          yield* play
            .expect(HtmlLocator.label("End (empty if running)"))
            .toHaveValue(`${monday}T10:00`);
          yield* play.click(button("Save"));
          const { actions } = yield* Fixture;
          expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
            _tag: "Save",
            editor: {
              kind: "block",
              fields: {
                startTime: dateTime(monday, "09:00"),
                endTime: dateTime(monday, "10:00"),
              },
            },
          });
        }),
    );

    it.effect("keeps recurring habit checkboxes independent across days", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        const checkbox = (date: string) =>
          Locator.inside(
            Locator.attr("data-day", date),
            HtmlLocator.role("checkbox", { name: "Complete Read" }),
          );
        yield* play.expect(checkbox(monday)).toBeChecked();
        yield* play.expect(checkbox(tuesday)).toBeChecked(false);
        yield* play.click(checkbox(tuesday));
        yield* play.expect(checkbox(tuesday)).toBeChecked();
        yield* play.expect(checkbox(wednesday)).toBeChecked(false);
        expect((yield* Ref.get(actions)).at(-1)).toEqual(
          Action.CompleteHabit({ id: "read", date: tuesday, completed: true }),
        );
      }),
    );

    it.effect("requests a cross-day move and resizes both edges by keyboard", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        yield* play.keydown(button(/^Edit Writing session:/), "ArrowRight", {
          alt: true,
        });
        yield* play.keydown(
          button("Adjust block start time: Writing session"),
          "ArrowUp",
        );
        yield* play.keydown(
          button("Adjust block end time: Writing session"),
          "ArrowDown",
        );
        expect(
          (yield* Ref.get(actions)).map((action) =>
            action._tag === "AdjustBlock"
              ? [action.payload.startTime, action.payload.endTime]
              : null,
          ),
        ).toEqual([
          [dateTime(tuesday, "10:00"), dateTime(tuesday, "11:00")],
          [dateTime(monday, "09:50"), dateTime(monday, "11:00")],
          [dateTime(monday, "10:00"), dateTime(monday, "11:10")],
        ]);
      }),
    );
  },
);

it.layer(TestApp(`/week?week=${wednesday}`), { buildPerTest: true })(
  "Midweek navigation",
  (it) => {
    it.effect("shows the full week without the Projects panel when opening a midweek date", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play.expect(grid(monday)).toExist();
        yield* play.expect(HtmlLocator.role("region", { name: "Projects" })).toBeAbsent();
      }),
    );
  },
);
