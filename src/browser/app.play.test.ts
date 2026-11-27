import { Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Context, Effect, Layer, Ref } from "effect";
import type { PlannerSnapshot } from "@/services/planner/schema";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { App } from "./app";
import { Action, LoadPlanner, MutatePlanner, Outcome } from "./data";
import { PlannerRoute } from "./routes";

const monday = "2026-08-17";
const tuesday = adjacentDay(monday, 1);
const wednesday = adjacentDay(monday, 2);
const dateTime = (day: string, time: string) =>
  new Date(`${day}T${time}`).toISOString();

const initial: PlannerSnapshot = {
  days: weekDays(monday).map((date) => ({
    date,
    tasks:
      date === monday
        ? [
            {
              id: "scheduled-task",
              title: "Plan the week",
              notes: "Review priorities",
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
  goals: [
    {
      id: "goal",
      title: "Read a book",
      status: "active",
      notes: "Read every day",
    },
  ],
  tasks: [],
  labels: [
    {
      id: "focus",
      name: "Focus",
      goalType: "minimum",
      goalMinutes: 60,
      weeklyGoalMinutes: 300,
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
    state: Ref.Ref<PlannerSnapshot>;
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

const TestServices = Layer.merge(
  LoadPlanner.toLayer(
    Effect.map(
      Fixture,
      ({ state }) =>
        () =>
          Ref.get(state),
    ),
  ),
  MutatePlanner.toLayer(
    Effect.map(
      Fixture,
      ({ actions, state }) =>
        ({ action }) =>
          Effect.gen(function* () {
            yield* Ref.update(actions, (previous) => [...previous, action]);
            if (action._tag === "Import")
              return Outcome.Failed({
                message: "Choose a valid Apple Health ZIP archive.",
              });
            if (action._tag === "Save" && action.editor.kind === "task") {
              const { fields } = action.editor;
              yield* Ref.update(state, (data) => ({
                ...data,
                tasks: [
                  ...data.tasks,
                  {
                    id: "task",
                    title: fields.title ?? "",
                    notes: fields.notes ?? "",
                    date: null,
                    completed: false,
                  },
                ],
              }));
            }
            if (action._tag === "CompleteTask")
              yield* Ref.update(state, (data) => ({
                ...data,
                tasks: data.tasks.map((task) =>
                  task.id === action.id
                    ? { ...task, completed: action.completed }
                    : task,
                ),
              }));
            if (action._tag === "Save" && action.editor.kind === "goal") {
              const { id, fields } = action.editor;
              const status: PlannerSnapshot["goals"][number]["status"] =
                fields.status === "achieved" ? "achieved" : "active";
              yield* Ref.update(state, (data) => ({
                ...data,
                goals: data.goals.map((goal) =>
                  goal.id === id
                    ? {
                        ...goal,
                        status,
                      }
                    : goal,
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
            if (action._tag === "Delete" && action.kind === "task")
              yield* Ref.update(state, (data) => ({
                ...data,
                tasks: data.tasks.filter(({ id }) => id !== action.id),
              }));
            return Outcome.Saved({ notice: "" });
          }),
    ),
  ),
).pipe(Layer.provideMerge(Fixture.layer));

const TestApp = (url: string) =>
  Layer.mergeAll(
    TestServices,
    Router.memory({ routes: PlannerRoute, url }),
    TestHost.layer(),
  );
const playApp = HtmlPlay.make(App, Router.props(PlannerRoute));
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

it.layer(TestApp("/stats"), { buildPerTest: true })("Stats", (it) => {
  it.effect(
    "shows the overview, filter tabs, and keyboard-accessible trends",
    () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play
          .expect(HtmlLocator.role("heading", { name: "Workouts this week" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("heading", { name: "Distance this week" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("heading", { name: "Current running pace" }))
          .toExist();
        yield* play
          .expect(HtmlLocator.role("tab", { name: "Running" }))
          .toHaveAttribute("aria-selected", "true");
        yield* play
          .expect(HtmlLocator.role("link", { name: "Timeline" }))
          .toBeAbsent();
        const chart = HtmlLocator.role("group", {
          name: "Pace across 2 sessions",
        });
        yield* play.keydown(chart, "Home");
        yield* play.expect(HtmlLocator.role("status")).toHaveText(/6:00 \/km/);
        yield* play.keydown(chart, "ArrowRight");
        yield* play.expect(HtmlLocator.role("status")).toHaveText(/5:00 \/km/);
        const router = yield* Router.Router;
        yield* play.click(HtmlLocator.role("tab", { name: "Distance" }));
        expect(router.location().url).toBe("/stats?metric=distance");
        yield* play
          .expect(
            HtmlLocator.role("group", { name: "Distance across 2 sessions" }),
          )
          .toExist();
        yield* play.change(
          HtmlLocator.role("combobox", { name: "Chart time range" }),
          "90",
        );
        expect(router.location().url).toContain("range=90");
        yield* play
          .expect(HtmlLocator.role("tab", { name: "Distance" }))
          .toHaveAttribute("aria-selected", "true");
        yield* play.click(HtmlLocator.role("tab", { name: "Cycling" }));
        expect(router.location().url).toContain("activity=cycling");
        expect(router.location().url).toContain("range=90");
        expect(router.location().url).toContain("metric=distance");
        yield* play
          .expect(HtmlLocator.role("tab", { name: "Cycling" }))
          .toHaveAttribute("aria-selected", "true");
        yield* play
          .expect(HtmlLocator.role("tabpanel", { name: "Cycling" }))
          .toHaveText(/Distance/);
      }),
  );
});
const dialog = (name: string) => HtmlLocator.role("dialog", { name });
const taskList = Locator.attr("class", "task-list");
const grid = (day: string) =>
  HtmlLocator.role("region", { name: `Daily time grid for ${day}` });

it.layer(TestApp("/"), { buildPerTest: true })("Planner", (it) => {
  it.effect("edits and toggles a personal goal independently", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const checkbox = HtmlLocator.role("checkbox", {
        name: "Complete Read a book",
      });
      yield* play
        .expect(Locator.inside(Locator.attr("class", "goal-row"), checkbox))
        .toExist();
      yield* play.click(button("Read a book"));
      yield* play.expect(dialog("Edit personal goal")).toExist();
      yield* play.click(button("Cancel"));
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.click(checkbox);
      yield* play.expect(dialog("Edit personal goal")).toBeAbsent();
      yield* play.expect(checkbox).toBeChecked();
      yield* play
        .expect(Locator.attr("data-status", "achieved"))
        .toHaveText("Achieved");
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked(false);
    }),
  );
  it.effect(
    "shows daily and weekly progress inside the editable time goal row",
    () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const row = Locator.attr("class", "time-goal-row");
        for (const period of ["daily", "weekly"]) {
          yield* play
            .expect(
              Locator.inside(
                row,
                HtmlLocator.role("progressbar", {
                  name: `Focus ${period} goal`,
                }),
              ),
            )
            .toExist();
        }
        yield* play.click(Locator.inside(row, button("Focus")));
        yield* play.expect(dialog("Edit time goal")).toExist();
      }),
  );
  it.effect("creates, checks off, and deletes a task using the editor", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const { actions } = yield* Fixture;
      yield* play.expect(button("Add task")).toBeAbsent();
      yield* play.expect(button("Start timer")).toBeAbsent();
      yield* play.expect(HtmlLocator.role("searchbox")).toBeAbsent();
      yield* play.click(button("Create"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Task" }));
      yield* play.expect(dialog("Add task")).toExist();
      // These inputs are uncontrolled; simulate the host's native submit payload.
      yield* play.fire(Locator.attr("class", "planner-editor"), "submit", {
        fields: { title: "Draft agenda", notes: "", date: "" },
        entries: [
          ["title", "Draft agenda"],
          ["notes", ""],
          ["date", ""],
        ],
      });
      yield* play.expect(dialog("Add task")).toBeAbsent();
      yield* play.expect(button("Draft agenda")).toExist();
      expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
        _tag: "Save",
        editor: { kind: "task", fields: { title: "Draft agenda" } },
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
      yield* play.expect(checkbox).toHaveAttribute("type", "checkbox");
      yield* play.expect(checkbox).toHaveAttribute("class", "input");
      yield* play.expect(remove).toExist();
      yield* play.click(edit);
      yield* play.expect(dialog("Edit task")).toExist();
      yield* play.click(button("Cancel"));
      yield* play.click(checkbox);
      yield* play
        .expect(HtmlLocator.role("checkbox", { name: "Complete Draft agenda" }))
        .toBeChecked();
      yield* play.expect(dialog("Edit task")).toBeAbsent();
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.CompleteTask({ id: "task", completed: true }),
      );
      yield* play.click(button("Delete task: Draft agenda"));
      yield* play.expect(dialog("Delete this item?")).toExist();
      yield* play.click(button("Delete permanently"));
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
});

it.layer(TestApp("/calendar?month=2026-08"), { buildPerTest: true })(
  "Calendar",
  (it) => {
    it.effect(
      "shows interactive day plans and creates items for the chosen date",
      () =>
        Effect.gen(function* () {
          const play = yield* playApp;
          const day = Locator.attr("data-day", monday);
          yield* play.expect(Locator.attr("class", "today-plan")).toBeAbsent();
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
          yield* play.click(button("Cancel"));
          yield* play.click(button(`Create on ${tuesday}`));
          yield* play.click(HtmlLocator.role("menuitem", { name: "Task" }));
          yield* play.expect(dialog("Add task")).toExist();
          yield* play
            .expect(HtmlLocator.label("Scheduled date"))
            .toHaveValue(tuesday);
          yield* play.click(button("Cancel"));
          yield* play.click(button(`Create on ${tuesday}`));
          yield* play.click(HtmlLocator.role("menuitem", { name: "Time" }));
          yield* play.expect(dialog("Add time block")).toExist();
          yield* play
            .expect(HtmlLocator.label("Start"))
            .toHaveValue(`${tuesday}T09:00`);
        }),
    );
  },
);

it.layer(TestApp(`/today?day=${monday}`), { buildPerTest: true })(
  "Today tasks and habits",
  (it) => {
    it.effect(
      "keeps habit editing in the context menu and completion in the row",
      () =>
        Effect.gen(function* () {
          const play = yield* playApp;
          const day = Locator.attr("data-day", monday);
          const row = Locator.inside(
            day,
            Locator.attr("class", "habit-control is-complete"),
          );
          const checkbox = Locator.inside(
            Locator.inside(day, Locator.attr("class", "habit-toggle")),
            HtmlLocator.role("checkbox", { name: "Complete Read" }),
          );
          yield* play.expect(checkbox).toBeChecked();
          yield* play.keydown(row, "ContextMenu");
          yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
          yield* play.expect(dialog("Edit habit")).toExist();
          yield* play.click(button("Cancel"));
          yield* play.click(checkbox);
          yield* play.expect(checkbox).toBeChecked(false);
          yield* play.expect(dialog("Edit habit")).toBeAbsent();
        }),
    );

    it.effect(
      "shows separate Tasks and Habits cards without an enclosing day card",
      () =>
        Effect.gen(function* () {
          const play = yield* playApp;
          const day = Locator.attr("data-day", monday);
          yield* play.expect(day).toHaveAttribute("class", "today-plan");
          const cards = Locator.inside(
            day,
            Locator.attr("class", "card today-records"),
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
            .toExist();
          yield* play
            .expect(
              Locator.inside(taskRow, button("Delete task: Plan the week")),
            )
            .toExist();
        }),
    );
  },
);

it.layer(TestApp(`/week?week=${monday}`), { buildPerTest: true })(
  "Week timeline",
  (it) => {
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
                startTime: `${monday}T09:00`,
                endTime: `${monday}T10:00`,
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

    it.effect("requests a cross-day move, edge resize, and grid drop", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        yield* play.keydown(button(/^Edit Writing session:/), "ArrowRight", {
          alt: true,
        });
        yield* play.keydown(
          button("Adjust block end time: Writing session"),
          "ArrowDown",
        );
        yield* play.drop(grid(wednesday), {
          data: { "application/x-life-planner-block": `block:move:${monday}` },
          y: 90,
          height: 240,
        });
        expect(
          (yield* Ref.get(actions)).map((action) =>
            action._tag === "Save"
              ? [action.editor.fields.startTime, action.editor.fields.endTime]
              : null,
          ),
        ).toEqual([
          [dateTime(tuesday, "10:00"), dateTime(tuesday, "11:00")],
          [dateTime(monday, "10:00"), dateTime(monday, "11:15")],
          [dateTime(wednesday, "09:00"), dateTime(wednesday, "10:00")],
        ]);
      }),
    );
  },
);

it.layer(TestApp("/menu"), { buildPerTest: true })(
  "Apple Health import",
  (it) => {
    it.effect("shows the import error returned for a dropped archive", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play.drop(
          Locator.text(
            "Drop an Apple Health export ZIP here or choose a file.",
          ),
          {
            files: [
              new File(["invalid"], "export.zip", { type: "application/zip" }),
            ],
          },
        );
        yield* play
          .expect(HtmlLocator.role("alert"))
          .toHaveText("Choose a valid Apple Health ZIP archive.");
      }),
    );
  },
);
