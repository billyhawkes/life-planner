import { Mount, Router } from "effect/ui";
import { Sortable } from "effect/ui/kit";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { RunAssetUpload } from "@krak-stack/registry/assets/asset-input/html";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import type { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { emptyDescription, encodeDescription } from "@/lib/description";
import { richTextFromString } from "@krak-stack/registry/rich-text/model";
import { Context, Effect, Layer, Ref, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { TrackRecordDrag } from "@/components/record-dnd";
import { DescriptionInteractions, registerReferenceTarget, type Reference } from "@/components/editor/reference";
import type { PlannerData as ScheduleData } from "@/lib/planner-data";
import type { WorkoutStats } from "@/services/workouts/schema";
import { CreateTask, DeleteTask, TaskQuery, UpdateTask } from "@/services/tasks/client";
import { CreateNote, DeleteNote, NoteQuery, UpdateNote } from "@/services/notes/client";
import type { Note } from "@/services/notes/schema";
import { decodeTaskForm, noTaskType, UpdateTaskRequest } from "@/services/tasks/schema";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { ImportWorkoutAsset } from "@/services/workouts/client/import-form";
import { AddWorkoutDialog } from "@/services/workouts/client/components/add-workout-dialog";
import { BudgetAccounts, BudgetQuery, CreateBudgetAccount, ImportBudget, PreviewBudget, UpdateBudgetAccount } from "@/services/budgets/client";
import { BudgetImportError, NewBudgetAccount, type BudgetAccount, type BudgetPreview } from "@/services/budgets/schema";
import { App } from "./app";
import { PlannerRoute } from "@/router";
import { CompleteHabit, CreateHabit, DeleteHabit, HabitQuery, UpdateHabit } from "@/services/habits/client";
import { CancelTimer, CreateBlock, DeleteBlock, StartTimer, StopTimer, TimelineQuery, UpdateBlock } from "@/services/timeline/client";
import { ProjectQuery, CreateProject, DeleteProject, UpdateProject } from "@/services/projects/client";
import { TimelineError } from "@/services/timeline/schema";
import { ProjectError } from "@/services/projects/schema";
import { Status } from "@/lib/status";
import { CreateWorkout, DeleteWorkout, UpdateWorkout, WorkoutQuery, WorkoutStatsQuery } from "@/services/workouts/client";
import { LifePlannerApiClient } from "@/api-client";
import { PlannerServices } from "./client";
import { decodeTaskChanges } from "@/services/tasks/client/editor";
import { Action, DeleteTarget, PlannerMutationError, recordKey } from "@/lib/editor";

const monday = "2026-08-17";
// The browser mount normally sends Tiptap's document changes.
const richTextMount = Mount.makeStream(
  "RichTextEditor.editor", {},
  (): Stream.Stream<{ _tag: "Changed"; value: RichTextDocument }> => Stream.empty,
);
const richTextEditor = Locator.attr("data-slot", "rich-text-editor");
const richTextSurface = Locator.make("rich text mount element", (root) =>
  richTextEditor.all(root).flatMap((editor) =>
    Locator.elements(editor).filter((node) =>
      node !== editor && node.tag === "div" && !node.attrs?.class && !node.children?.length)),
);
const storedField = (name: string) => Locator.and(Locator.tag("input"), Locator.attr("type", "hidden"), Locator.attr("name", name));
const mondayNoon = Date.parse(`${monday}T12:00:00Z`);
const tuesday = adjacentDay(monday, 1);
const wednesday = adjacentDay(monday, 2);
const scheduledTaskDrag = (date: string): Sortable.Event => ({
  _tag: "Dropped",
  id: recordKey("task", "scheduled-task"),
  from: { list: monday, index: 0 },
  to: { list: date, index: date === monday ? 1 : 0 },
});
const taskZone = (date: string) => Locator.attr("data-day", date);
const dateTime = (day: string, time: string) =>
  new Date(`${day}T${time}-04:00`).toISOString();

type PlannerData = ScheduleData & { readonly overview: typeof WorkoutStats.Type | null };
const textDocument = (text: string) => encodeDescription(richTextFromString(text));
const initial: PlannerData = {
  days: weekDays(monday).map((date) => ({
    date,
    tasks:
      date === monday
        ? [
            {
              id: "scheduled-task",
              title: "Plan the week",
              notes: textDocument("Review priorities"),
              projectId: null,
              date,
               status: "todo",
                type: null,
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
      icon: "folder-open",
      status: "todo",
      notes: emptyDescription,
      archived: false,
      goalType: "minimum",
      goalMinutes: 60,
      weeklyGoalMinutes: 300,
      color: "#327b68",
    },
    {
      id: "read-book",
      name: "Read a book",
      icon: "book-open",
      status: "in-progress",
      notes: textDocument("Read every day"),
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
      referenceType: "project",
      referenceId: "focus",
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
    notes: Ref.Ref<readonly Note[]>;
    timelineUnavailable: Ref.Ref<boolean>;
  }
>()("PlannerPlayFixture") {
  static readonly layer = Layer.effect(
    Fixture,
    Effect.gen(function* () {
      return {
         state: yield* Ref.make(initial),
         actions: yield* Ref.make<readonly Action[]>([]),
         notes: yield* Ref.make<readonly Note[]>([]),
        timelineUnavailable: yield* Ref.make(false),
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
               const payload = yield* decodeTaskForm(fields).pipe(Effect.orDie);
              yield* Ref.update(state, (data) => {
                const previous = data.tasks
                  .concat(data.days.flatMap((day) => day.tasks))
                  .find((task) => task.id === id);
                 const status = payload.status ?? previous?.status ?? "todo";
                 const task = {
                  id: id ?? "task",
                  title: fields.title ?? "",
                  notes: fields.notes ?? "",
                  projectId: fields.projectId || null,
                  date,
                   status,
                   type: payload.type === undefined ? previous?.type ?? null : payload.type,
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
                 const { title, date, notes, projectId, type } = action.payload;
                 const status = action.payload.status ?? task.status;
                const updated = {
                  ...task,
                  title: title ?? task.title,
                  date: date === undefined ? task.date : date,
                  notes: notes ?? task.notes,
                  projectId: projectId === undefined ? task.projectId : projectId,
                   status,
                   type: type === undefined ? task.type : type,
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
               const status = Schema.is(Status)(fields.status) ? fields.status : undefined;
              yield* Ref.update(state, (data) => ({
                ...data,
                projects: data.projects.map((project) =>
                  project.id === id
                    ? {
                         ...project,
                         name: fields.name ?? project.name,
                         notes: fields.notes ?? project.notes,
                         status: status ?? project.status,
                         icon: fields.icon ?? project.icon,
                      }
                    : project,
                ),
               }));
             }
             if (action._tag === "Start") {
               yield* Ref.update(state, (data) => ({
                 ...data,
                 blocks: [...data.blocks, {
                   id: "running-timer",
                   referenceType: action.referenceType,
                   referenceId: action.referenceId,
                   startTime: dateTime(monday, "08:00"),
                   endTime: null,
                   notes: "",
                 }],
               }));
             }
             if (action._tag === "Stop") {
               yield* Ref.update(state, (data) => ({
                 ...data,
                 blocks: data.blocks.map((block) => block.id === action.id
                   ? { ...block, endTime: dateTime(monday, "09:00") }
                   : block),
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

const logoAssetId = "057160a6-fb9f-4f63-aa50-cf49c0a174a7";
const savedForm = (kind: "task" | "project" | "block", id: string | null, payload: object) =>
  Action.Save({
    editor: {
      kind, id,
      fields: Object.fromEntries(Object.entries(payload).map(([key, value]) =>
        [key, kind === "task" && key === "type" && value === null ? noTaskType : String(value ?? "")])),
    },
  });
const projectMutation = fixtureMutation.pipe(Effect.map((run) => (action: Action) =>
  run(action).pipe(Effect.asVoid, Effect.mapError(({ message }) => new ProjectError({ message }))),
));
const timelineMutation = fixtureMutation.pipe(Effect.map((run) => (action: Action) =>
  run(action).pipe(Effect.asVoid, Effect.mapError(({ message, maximumReached }) =>
    new TimelineError({ message, maximumReached }),
  )),
));
const taskResult = (state: Ref.Ref<PlannerData>, id: string) => Ref.get(state).pipe(
  Effect.map(({ tasks, days }) => [...tasks, ...days.flatMap((day) => day.tasks)].find((task) => task.id === id)),
  Effect.filterOrFail((task) => task !== undefined, () => new HttpApiError.NotFound()),
);
const TestNotes = Layer.mergeAll(
  NoteQuery.toLayer(Effect.map(Fixture, ({ notes }) => () => Ref.get(notes))),
  CreateNote.toLayer(Effect.map(Fixture, ({ notes }) => ({ payload }) => {
    const note = { ...payload, id: "note" };
    return Ref.update(notes, (rows) => [...rows, note]).pipe(Effect.as(note));
  })),
  UpdateNote.toLayer(Effect.map(Fixture, ({ notes }) => ({ params: { id }, payload }) =>
    Ref.updateAndGet(notes, (rows) => rows.map((row) => row.id === id ? {
      ...row,
      name: payload.name ?? row.name,
      description: payload.description ?? row.description,
    } : row)).pipe(
      Effect.flatMap((rows) => {
        const note = rows.find((row) => row.id === id);
        return note ? Effect.succeed(note) : Effect.fail(new HttpApiError.NotFound());
      }),
    ),
  )),
  DeleteNote.toLayer(Effect.map(Fixture, ({ notes }) => ({ params: { id } }) =>
    Ref.update(notes, (rows) => rows.filter((row) => row.id !== id)),
  )),
);
const TestServices = (accountLogoId: string | null, withSpending = false) => Layer.mergeAll(
  TestNotes,
  Layer.unwrap(Effect.gen(function* () {
    const accounts = yield* Ref.make<readonly (typeof BudgetAccount.Type)[]>([
      { id: "49b39a22-d642-4fba-8856-ef311c454180", name: "Credit card", notes: null, url: null, logoAssetId: accountLogoId },
    ]);
    return Layer.mergeAll(
      BudgetQuery.toLayer(Effect.succeed(() => Ref.get(accounts).pipe(Effect.map((rows) =>
        rows.flatMap(({ name, logoAssetId }) => withSpending ? [
          {
            id: "groceries", date: "2026-09-08", description: "Grocery store", cents: -6000,
            type: "expense" as const, categories: ["Groceries"], account: name, accountLogoAssetId: logoAssetId,
          },
          {
            id: "coffee", date: "2026-11-08", description: "Coffee shop", cents: -2000,
            type: "expense" as const, categories: ["Dining"], account: name, accountLogoAssetId: logoAssetId,
          },
          {
            id: "pay", date: "2026-11-10", description: "Pay", cents: 10000,
            type: "income" as const, categories: ["Income"], account: name, accountLogoAssetId: logoAssetId,
          },
        ] : name === "Travel card" ? [{
          id: "purchase", date: "2026-11-08", description: "Sample purchase", cents: -100,
          type: "expense" as const, categories: [], account: name, accountLogoAssetId: logoAssetId,
        }] : []),
      )))),
      BudgetAccounts.toLayer(Effect.succeed(() => Ref.get(accounts))),
      CreateBudgetAccount.toLayer(Effect.succeed(({ payload }) => {
        const account = { ...payload, id: "5beec2c8-96f9-427c-bc62-f2378ea17182" };
        return Ref.update(accounts, (rows) => [...rows, account]).pipe(Effect.as(account));
      })),
      UpdateBudgetAccount.toLayer(Effect.succeed(({ accountId, details }) => {
        const account = { id: accountId, ...details };
        return Ref.update(accounts, (rows) => rows.map((row) => row.id === accountId ? account : row)).pipe(Effect.as(account));
      })),
    );
  })),
  ProjectQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.map(({ projects }) => projects)),
  )),
  TimelineQuery.toLayer(Effect.map(Fixture, ({ state, timelineUnavailable }) => () =>
    Ref.get(timelineUnavailable).pipe(Effect.flatMap((unavailable) =>
      unavailable ? Effect.fail(new HttpApiError.InternalServerError())
        : Ref.get(state).pipe(Effect.map(({ projects, blocks }) => ({ projects, blocks }))),
    )),
  )),
  HabitQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.map(({ days }) => days.flatMap(({ habits }) => habits))),
  )),
  WorkoutStatsQuery.toLayer(Effect.map(Fixture, ({ state }) => () =>
    Ref.get(state).pipe(Effect.flatMap(({ overview }) => overview ? Effect.succeed(overview) : Effect.fail(new HttpApiError.InternalServerError()))),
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
  CreateProject.toLayer(Effect.map(projectMutation, (run) => ({ payload }) => run(savedForm("project", null, payload)))),
  UpdateProject.toLayer(Effect.map(projectMutation, (run) => ({ params: { id }, payload }) => run(savedForm("project", id, payload)))),
  DeleteProject.toLayer(Effect.map(projectMutation, (run) => ({ params: { id } }) => run(Action.Delete({ kind: "project", id })))),
  CreateBlock.toLayer(Effect.map(timelineMutation, (run) => ({ payload }) => run(savedForm("block", null, payload)))),
  UpdateBlock.toLayer(Effect.map(timelineMutation, (run) => ({ id, payload, scope }) =>
    run(scope === undefined ? savedForm("block", id, payload) : Action.AdjustBlock({ id, payload })),
  )),
  DeleteBlock.toLayer(Effect.map(timelineMutation, (run) => ({ params: { id } }) => run(Action.Delete({ kind: "block", id })))),
  StartTimer.toLayer(Effect.map(timelineMutation, (run) => ({ payload }) =>
    run(Action.Start({ ...payload, confirmMaximum: payload.confirmMaximum ?? false })),
  )),
  StopTimer.toLayer(Effect.map(timelineMutation, (run) => ({ params: { id } }) => run(Action.Stop({ id })))),
  CancelTimer.toLayer(Effect.map(timelineMutation, (run) => ({ params: { id } }) => run(Action.CancelTimer({ id })))),
  CreateHabit.toLayer(({ payload }) => Effect.succeed({ ...payload, id: "habit" })),
  UpdateHabit.toLayer(({ params: { id }, payload }) => Effect.succeed({ ...payload, id })),
  DeleteHabit.toLayer(() => Effect.void),
  CompleteHabit.toLayer(Effect.map(fixtureMutation, (run) => ({ id, date, completed }) =>
    run(Action.CompleteHabit({ id, date, completed })).pipe(
      Effect.as({ date, completed }), Effect.mapError(() => new HttpApiError.InternalServerError()),
    ),
  )),
  CreateWorkout.toLayer(({ payload }) => Effect.succeed({
    ...payload, id: "workout", sourceName: "Test", endDate: payload.startDate, indoor: payload.indoor ?? false,
  })),
  UpdateWorkout.toLayer(Effect.gen(function* () {
    const run = yield* fixtureMutation;
    const { state } = yield* Fixture;
    return ({ id, payload }) => run(Action.UpdateWorkout({ id, payload })).pipe(
      Effect.mapError(() => new HttpApiError.InternalServerError()),
      Effect.andThen(Ref.get(state)),
      Effect.map(({ days }) => days.flatMap((day) => day.workouts).find((workout) => workout.id === id)),
      Effect.filterOrFail((workout) => workout !== undefined, () => new HttpApiError.NotFound()),
    );
  })),
  DeleteWorkout.toLayer(() => Effect.void),
  CreateTask.toLayer(Effect.gen(function* () {
    const run = yield* fixtureMutation;
    const { state } = yield* Fixture;
    return ({ payload }) => run(savedForm("task", null, payload)).pipe(
      Effect.mapError(() => new HttpApiError.InternalServerError()),
      Effect.andThen(taskResult(state, "task").pipe(Effect.mapError(() => new HttpApiError.InternalServerError()))),
    );
  })),
  UpdateTask.toLayer(Effect.gen(function* () {
    const run = yield* fixtureMutation;
    const { state } = yield* Fixture;
    return ({ params: { id }, payload }) => run(Action.UpdateTask({ id, payload })).pipe(
      Effect.mapError(() => new HttpApiError.InternalServerError()),
      Effect.andThen(taskResult(state, id)),
    );
  })),
  DeleteTask.toLayer(Effect.map(fixtureMutation, (run) => ({ params: { id } }) =>
    run(Action.Delete({ kind: "task", id })).pipe(Effect.asVoid, Effect.mapError(() => new HttpApiError.InternalServerError())),
  )),
).pipe(Layer.provideMerge(Fixture.layer));

const firstMatch = {
  id: "30582fad-ff0a-4ddb-9ee7-a411b114acca", date: "2026-11-05", description: "STARBUCKS",
  cents: -450, type: "expense" as const, categories: [],
};
const secondMatch = { ...firstMatch, id: "c32bb62f-411a-47b9-a26d-88d76dda8348", categories: ["Dining"] };
const testFileImport = (withStatements = false, allMatched = false, previewDelay = 0) => Layer.mergeAll(
  assetLibraryLayer.pipe(
    Layer.provide(AssetsClient.layer({ baseUrl: "http://planner.test" })),
    Layer.provide(
      Layer.succeed(HttpClient.HttpClient, HttpClient.make((request, url) =>
        Effect.succeed(HttpClientResponse.fromWeb(request,
          withStatements && request.method === "GET" && url.pathname === "/api/assets"
            ? Response.json({
                items: [
                  {
                    id: "627191a0-68a5-4192-b093-81329de79446",
                    name: "November statement",
                    mimeType: "application/pdf",
                    byteSize: 42,
                    createdAt: "2026-12-01T00:00:00.000Z",
                    updatedAt: "2026-12-01T00:00:00.000Z",
                  },
                  {
                    id: logoAssetId,
                    name: "Bank.png",
                    mimeType: "image/png",
                    url: `/api/assets/${logoAssetId}/file`,
                    byteSize: 16,
                    createdAt: "2026-12-01T00:00:00.000Z",
                    updatedAt: "2026-12-01T00:00:00.000Z",
                  },
                ],
                stats: { assetCount: 2, storageUsedBytes: 58 },
              })
            : new Response(null, { status: 404 }),
        )),
      )),
    ),
  ),
  RunAssetUpload.toLayer(Effect.succeed(() => Stream.empty)),
  ImportWorkoutAsset.toLayer(Effect.succeed(() => Effect.void)),
  PreviewBudget.toLayer(Effect.succeed(({ payload: request }) => (withStatements
    ? Effect.succeed<BudgetPreview>({
        ...request,
        account: "Credit card",
        hash: "a".repeat(64),
        confirmationId: "5e2aa9ee-c7f2-4188-ac9c-5ce6d34c8454",
        matchGroups: [
          [firstMatch, secondMatch],
          [{ ...firstMatch, date: "2026-11-06", description: "NO FRILLS", cents: -2000, categories: ["Groceries"] }],
           [secondMatch],
        ],
        rows: [
          { date: "2026-11-05", description: "Starbucks", cents: -450, type: "expense", categories: ["Dining"], matchGroup: allMatched ? 0 : null },
          {
            date: "2026-11-06", description: "No Frills", cents: -2000, type: "expense", categories: ["Groceries"],
            matchGroup: 1,
          },
          ...Array.from({ length: 9 }, (_, index) => ({
            date: "2026-11-06", description: `Store ${index + 1}`, cents: -100,
            type: "unclassified" as const, categories: [], matchGroup: 2,
          })),
        ],
      })
    : Effect.fail(new BudgetImportError({ message: "No statement fixture" }))).pipe(Effect.delay(previewDelay)))),
  ImportBudget.toLayer(Effect.succeed(({ payload: { rows, confirmationId } }) => withStatements
    ? Effect.sync(() => {
         expect(confirmationId).toBe("5e2aa9ee-c7f2-4188-ac9c-5ce6d34c8454");
         if (allMatched && rows[0]?.type === "expense") {
           expect(rows).toEqual([{
             date: "2026-11-05", description: "Starbucks", cents: -450, type: "expense", categories: ["Dining"], sourceIndex: 0,
             updateMatches: [{ id: firstMatch.id, type: firstMatch.type, categories: [] }],
           }]);
           return { imported: 0, updated: 1, skipped: 0 };
         }
        expect(rows).toEqual([
          {
            date: "2026-11-05", description: "Starbucks", cents: -450, type: "transfer", categories: ["Software", "Subscription"], sourceIndex: 0,
             ...(allMatched ? { updateMatches: [firstMatch, secondMatch].map(({ id, type, categories }) => ({ id, type, categories })) } : {}),
          },
        ]);
         return { imported: allMatched ? 0 : 1, updated: allMatched ? 2 : 0, skipped: 0 };
      })
    : Effect.fail(new BudgetImportError({ message: "No statement fixture" })))),
);
const TestWorkoutImport = testFileImport();

const TestApp = (url: string, allMatched = false, accountLogoId: string | null = null, withSpending = false) =>
  Layer.mergeAll(
    TestServices(accountLogoId, withSpending),
    Router.memory({ routes: PlannerRoute, url }),
    TestHost.layer(),
    url === "/budgets" || url.startsWith("/budgets/import") || url === "/assets" ? testFileImport(true, allMatched) : TestWorkoutImport,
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
const taskStatusButton = (title: string) => HtmlLocator.role("combobox", { name: `Status for ${title}` });
const statusChoice = (name: string) => HtmlLocator.role("option", { name });
const create = button("Search or create");
const palette = HtmlLocator.role("dialog", { name: "Search or create" });
const paletteSearch = HtmlLocator.role("combobox", { name: "Search actions and resources" });
const option = (name: string) => Locator.inside(palette, HtmlLocator.role("option", { name }));
const activeSidebarLink = Locator.inside(Locator.tag("aside"), Locator.attr("aria-current", "page"));
const breadcrumb = HtmlLocator.role("navigation", { name: "Breadcrumb" });

it.layer(TestApp("/"), { buildPerTest: true })("Notes", (it) => {
  it.effect("opens linked records in nested editors and restores the unsaved source", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play.press("n");
      const name = Locator.inside(dialog("Add note"), HtmlLocator.label("Name"));
      yield* play.type(name, "Keep this draft");
      play.root.send({ _tag: "OpenReference", reference: { kind: "task", id: "scheduled-task", label: "Old title" } });
      const task = dialog("Edit task");
      yield* play.expect(task).toHaveAttribute("data-nested", "");
      yield* play.expect(Locator.inside(task, HtmlLocator.label("Title"))).toHaveValue("Plan the week");
      yield* play.click(Locator.inside(task, button("Close")));
      play.root.send({ _tag: "EditorExited" });
      yield* play.expect(name).toHaveValue("Keep this draft");
      expect(router.location().url).toBe("/");
    }),
  );

  it.effect("keeps the full selection in task notes when the title is truncated", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.press("n");
      const text = "Long selection ".repeat(300) + "end";
      yield* play.mounted(DescriptionInteractions, { text, token: "long-selection" });
      const task = dialog("Add task");
      yield* play.expect(Locator.inside(task, HtmlLocator.label("Title"))).toHaveValue(text.slice(0, 200));
      yield* play.expect(Locator.inside(task, storedField("notes"))).toHaveValue(textDocument(text));
    }),
  );

  it.effect("creates a task from a rich-text block without replacing the unsaved note", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const { state, notes } = yield* Fixture;
      yield* play.press("n");
      const note = dialog("Add note");
      const name = Locator.inside(note, HtmlLocator.label("Name"));
      yield* play.type(name, "Unfinished note");
      yield* play.mounted(richTextMount, {
        _tag: "Changed",
        value: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Call Sam" }] }] },
      });
      yield* play.mounted(DescriptionInteractions, { text: "Call Sam", token: "cancel" });
      const task = dialog("Add task");
      yield* play.expect(task).toHaveAttribute("data-nested", "");
      yield* play.expect(Locator.inside(task, HtmlLocator.label("Title"))).toHaveValue("Call Sam");
      yield* play.click(Locator.inside(task, button("Close")));
      yield* play.expect(task).toBeAbsent();
      yield* play.expect(name).toHaveValue("Unfinished note");
      const inserted: Reference[] = [];
      const target = registerReferenceTarget((reference) => !!inserted.push(reference));
      yield* play.mounted(DescriptionInteractions, { text: "Call Sam", token: target.token });
      yield* play.type(Locator.inside(task, HtmlLocator.label("Title")), "Call Sam tomorrow");
      yield* play.click(Locator.inside(task, button("Save")));
      yield* play.expect(task).toBeAbsent();
      yield* play.expect(name).toHaveValue("Unfinished note");
      expect(inserted).toEqual([{ kind: "task", id: "task", label: "Call Sam tomorrow" }]);
      expect(yield* Ref.get(notes)).toEqual([]);
      expect((yield* Ref.get(state)).tasks).toMatchObject([{ title: "Call Sam tomorrow", date: null }]);
    }),
  );

  it.effect("creates a rich text note and preserves concurrent description changes when renaming", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const description = textDocument("Agenda\nReview priorities");
       const notesPanel = HtmlLocator.role("region", { name: "Notes" });
       yield* play.click(Locator.inside(notesPanel, button("Add note")));
       const addNote = HtmlLocator.role("dialog", { name: "Add note" });
       const newNoteForm = Locator.inside(addNote, HtmlLocator.role("form", { name: "New note form" }));
       yield* play.fire(newNoteForm, "submit", {
         fields: { name: "Monday plans", description },
       });
        expect(router.location().url).toBe("/");
        yield* play.expect(addNote).toBeAbsent();
       yield* play.click(Locator.inside(notesPanel, button("Monday plans")));
       expect(router.location().url).toBe("/");
       const editNote = dialog("Edit note");
       const edit = Locator.inside(editNote, HtmlLocator.role("form", { name: "Edit note form" }));
      const name = Locator.inside(edit, HtmlLocator.label("Name"));
      yield* play.expect(name).toHaveValue("Monday plans");
       yield* play.expect(Locator.inside(edit, richTextEditor)).toExist();
       yield* play.expect(Locator.inside(edit, storedField("description"))).toHaveValue(description);
      yield* play.expect(Locator.inside(edit, button("Save"))).toBeAbsent();
      const { notes } = yield* Fixture;
       const updatedDescription = textDocument("Edited in another tab");
       yield* Ref.update(notes, (rows) => rows.map((note) => ({ ...note, description: updatedDescription })));
       yield* play.type(name, "Draft plans");
       yield* play.type(name, "Tuesday plans");
       yield* play.expect(Locator.inside(editNote, HtmlLocator.role("status"))).toHaveText("Changes pending…");
       yield* play.click(Locator.inside(editNote, button("Expand editor")));
       expect(router.location().url).toBe("/notes/note");
       yield* play.expect(editNote).toBeAbsent();
       yield* play.expect(HtmlLocator.role("link", { name: "Close note" })).toBeAbsent();
       yield* play.expect(Locator.inside(breadcrumb, HtmlLocator.role("heading", { name: "Tuesday plans" }))).toExist();
       yield* play.expect(Locator.inside(breadcrumb, HtmlLocator.role("link", { name: "Notes" })))
         .toHaveAttribute("href", "/notes");
       yield* router.navigate("/notes");
      yield* play.expect(HtmlLocator.role("cell", { name: "Monday plans" })).toExist();
      yield* TestClock.adjust("1 second");
      expect(yield* Ref.get(notes)).toEqual([
         { id: "note", name: "Tuesday plans", description: updatedDescription },
      ]);
         yield* router.navigate("/");
         yield* play.click(Locator.inside(notesPanel, button("Tuesday plans")));
         yield* play.expect(Locator.inside(editNote, storedField("description"))).toHaveValue(updatedDescription);
        const deleteNote = Locator.inside(editNote, button("Delete note"));
        const confirmation = HtmlLocator.role("alertdialog", { name: "Delete this item?" });
        yield* play.click(deleteNote);
        yield* play.expect(editNote).toHaveAttribute("data-nested-dialog-open", "");
        yield* play.expect(confirmation).toHaveAttribute("data-nested", "");
        yield* play.click(Locator.inside(confirmation, button("Close")));
        yield* play.expect(confirmation).toBeAbsent();
        yield* play.expect(editNote).toExist();
        yield* play.expect(Locator.and(editNote, Locator.attr("data-nested-dialog-open"))).toBeAbsent();
        play.root.send({ _tag: "ConfirmationExited" });

        yield* play.click(deleteNote);
        yield* play.click(Locator.inside(confirmation, button("Delete permanently")));
        expect(router.location().url).toBe("/");
        yield* play.expect(confirmation).toBeAbsent();
        yield* play.expect(editNote).toBeAbsent();
       yield* play.expect(Locator.inside(notesPanel, button("Tuesday plans"))).toBeAbsent();
    }),
  );
});

it.layer(TestApp("/tasks"), { buildPerTest: true })("Task and project tables", (it) => {
  it.effect("opens tasks and projects from their tables without separate add buttons", () =>
    Effect.gen(function* () {
      const { state } = yield* Fixture;
      yield* Ref.update(state, (data) => ({
        ...data,
        days: data.days.map((day) => ({
          ...day,
          tasks: day.tasks.map((task) => ({ ...task, projectId: "focus", type: "bug" as const })),
        })),
        projects: data.projects.map((project) => project.id === "read-book" ? { ...project, icon: "library-big" } : project),
      }));
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play.expect(button("Add task")).toBeAbsent();
      const taskCell = HtmlLocator.role("cell", { name: "Plan the week" });
      const focusCell = HtmlLocator.role("cell", { name: "Focus" });
      yield* play.expect(Locator.inside(taskCell, Locator.tag("svg"))).toBeAbsent();
      yield* play.expect(Locator.inside(HtmlLocator.role("cell", { name: "To do" }), Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(HtmlLocator.role("cell", { name: "Bug" }), Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(focusCell, Locator.tag("svg"))).toExist();
      yield* play.click(HtmlLocator.role("row", { name: /Plan the week/ }));
      expect(router.location().url).toBe("/tasks/scheduled-task/edit");
      yield* play.expect(Locator.inside(breadcrumb, HtmlLocator.role("link", { name: "Tasks" })))
        .toHaveAttribute("href", "/tasks");
      yield* router.navigate("/projects");
      yield* play.expect(button("Add project")).toBeAbsent();
      yield* play.expect(Locator.inside(focusCell, Locator.tag("svg"))).toExist();
      const readCell = HtmlLocator.role("cell", { name: "Read a book" });
      yield* play.expect(Locator.inside(readCell, Locator.attr("d", "M7 3v18"))).toExist();
      yield* play.expect(Locator.inside(readCell, Locator.tag("img"))).toBeAbsent();
      yield* play.click(HtmlLocator.role("row", { name: /Focus/ }));
      expect(router.location().url).toBe("/projects/focus");
      yield* play.expect(Locator.inside(breadcrumb, HtmlLocator.role("link", { name: "Projects" })))
        .toHaveAttribute("href", "/projects");
    }),
  );
});

it.effect("encodes only edited task fields in an autosave request", () =>
  Effect.gen(function* () {
    const encode = Schema.encodeEffect(Schema.toCodecJson(UpdateTaskRequest.fields.payload));
    for (const [fields, expected] of [
      [{ type: "bug" }, { type: "bug" }],
      [{ status: "in-progress" }, { status: "in-progress" }],
      [{ projectId: "no-project" }, { projectId: null }],
      [{ type: noTaskType, date: "" }, { type: null, date: null }],
    ] as const) {
      const changes = decodeTaskChanges(fields);
      expect(changes._tag).toBe("Some");
      if (changes._tag === "Some") expect(yield* encode(changes.value)).toStrictEqual(expected);
    }
  }),
);

const statementItem = option("Import statement");
const budgetAccountPicker = HtmlLocator.role("combobox", { name: "Account" });
const accountOnlyStatementUrl = "/budgets/import?tab=log&accountId=49b39a22-d642-4fba-8856-ef311c454180";
const statementUrl = `${accountOnlyStatementUrl}&assetId=627191a0-68a5-4192-b093-81329de79446`;

it.layer(TestApp(statementUrl, false, logoAssetId), { buildPerTest: true })("Budget account with a logo", (it) => {
  it.effect("shows the logo in the selected value and the account options", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const src = `/api/assets/${logoAssetId}/file`;
      yield* play.click(button("Choose another statement"));
      yield* play.expect(Locator.inside(budgetAccountPicker, Locator.tag("img"))).toHaveAttribute("src", src);
      yield* play.click(budgetAccountPicker);
      const creditCard = HtmlLocator.role("option", { name: "Credit card" });
      yield* play.expect(Locator.inside(creditCard, Locator.tag("img"))).toHaveAttribute("src", src);
    }),
  );
});

it.layer(TestApp(statementUrl, true), { buildPerTest: true })("Statement with matching transactions", (it) => {
  it.effect("skips exact and less classified duplicates and keeps skipped rows out of bulk selection", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const bulk = HtmlLocator.role("checkbox", { name: "Select all rows on this page" });
      const purchase = HtmlLocator.role("checkbox", { name: "Select row: Starbucks (row 1)" });
       const other = HtmlLocator.role("checkbox", { name: "Select row: No Frills (row 2)" });
       const uncategorized = HtmlLocator.role("checkbox", { name: "Select row: Store 1 (row 3)" });
       yield* play.expect(purchase).toHaveAttribute("aria-checked", "true");
       yield* play.expect(other).toHaveAttribute("aria-checked", "false");
       yield* play.expect(uncategorized).toHaveAttribute("aria-checked", "false");
      yield* play.click(button("Actions: No Frills (row 2)"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
      const saveTo = HtmlLocator.role("combobox", { name: "Save to" });
       yield* play.expect(saveTo).toHaveText("Skip duplicate");
      yield* play.click(button("Save changes"));
      yield* play.click(button("Actions: Starbucks (row 1)"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
      yield* play.click(saveTo);
      yield* play.click(HtmlLocator.role("option", { name: "Add as separate transaction" }));
      yield* play.click(button("Save changes"));
      yield* play.click(bulk);
      yield* play.click(bulk);
      yield* play.expect(purchase).toHaveAttribute("aria-checked", "true");
       yield* play.expect(other).toHaveAttribute("aria-checked", "false");
       yield* play.expect(uncategorized).toHaveAttribute("aria-checked", "false");
       yield* play.expect(button("Result: Starbucks (row 1)")).toHaveText("Add separate transaction");
    }),
  );
  for (const flag of ["Missing type", "Missing categories"]) {
    it.effect(`opens the transaction editor from ${flag}`, () =>
      Effect.gen(function* () {
        const play = yield* playApp;
         yield* play.click(button("Result: Store 1 (row 3)"));
        yield* play.click(HtmlLocator.role("menuitem", { name: flag }));
        const editor = HtmlLocator.role("dialog", { name: "Edit transaction" });
        yield* play.expect(Locator.inside(editor, Locator.text("Store 1"))).toExist();
      }),
    );
  }
  it.effect("lists the import outcome separately from missing classification details", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
       yield* play.expect(HtmlLocator.role("columnheader", { name: "Result" })).toExist();
       yield* play.click(button("Result: Store 1 (row 3)"));
       for (const name of ["Skip duplicate", "Missing type", "Missing categories"])
        yield* play.expect(HtmlLocator.role("menuitem", { name })).toExist();
    }),
  );
  it.effect("only saves matches whose missing classification the import fills", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.click(button("Confirm import"));
      yield* play.expect(Locator.text("Updated 1 transaction.")).toExist();
    }),
  );
  it.effect("overrides all saved matches for a selected statement row", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
       const outcome = button("Result: Starbucks (row 1)");
       yield* play.expect(outcome).toHaveText("Update duplicate");
       yield* play.expect(button("Result: No Frills (row 2)")).toHaveText("Skip duplicate");
      yield* play.expect(HtmlLocator.role("columnheader", { name: /Duplicate/ })).toBeAbsent();
      yield* play.click(HtmlLocator.role("checkbox", { name: "Select all rows on this page" }));
      const selected = HtmlLocator.role("checkbox", { name: "Select row: Starbucks (row 1)" });
      yield* play.click(selected);
      yield* play.click(button("Actions: Starbucks (row 1)"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
      for (const name of ["Dining", "Software", "Subscription"])
        yield* play.click(HtmlLocator.role("checkbox", { name }));
      const typeInput = HtmlLocator.role("combobox", { name: "Transaction type" });
      const transfer = HtmlLocator.role("option", { name: "Transfer" });
      yield* play.expect(Locator.inside(typeInput, Locator.attr("width", "15"))).toExist();
      yield* play.click(typeInput);
      yield* play.expect(Locator.inside(transfer, Locator.attr("width", "15"))).toExist();
       yield* play.click(transfer);
       yield* play.click(HtmlLocator.role("combobox", { name: "Save to" }));
       yield* play.click(HtmlLocator.role("option", { name: "Override duplicates" }));
      yield* play.click(button("Save changes"));
       yield* play.expect(outcome).toHaveText("Update 2 duplicates");
       yield* play.click(outcome);
       yield* play.click(HtmlLocator.role("menuitem", { name: "Update 2 duplicates" }));
      const dialog = HtmlLocator.role("dialog", { name: "Compare duplicates" });
      const comparison = Locator.inside(dialog, HtmlLocator.role("table", { name: "Duplicate comparison" }));
       const match = Locator.inside(comparison, HtmlLocator.role("row", { name: /Will update.*Saved: Expense.*Saved: Dining/ }));
       yield* play.expect(Locator.inside(match, HtmlLocator.role("cell", { name: /STARBUCKS.*Will update/ }))).toExist();
       yield* play.expect(Locator.inside(match, HtmlLocator.role("cell", { name: /Saved: Expense.*Import: Transfer/ }))).toExist();
       yield* play.expect(Locator.inside(match, HtmlLocator.role("cell", { name: /Saved: Dining.*Import: Software.*Subscription/ }))).toExist();
       yield* play.expect(Locator.inside(comparison, HtmlLocator.role("columnheader", { name: /^(Match|Status)$/ }))).toBeAbsent();
       yield* play.expect(Locator.inside(comparison, HtmlLocator.role("row", { name: /Will update/ }))).toHaveCount(2);
      yield* play.click(Locator.inside(dialog, button("Close")));
      yield* play.expect(dialog).toBeAbsent();
      yield* play.click(selected);
       yield* play.expect(outcome).toHaveText("Skip");
      yield* play.expect(button("Confirm import")).toHaveAttribute("disabled", "");
      yield* play.click(selected);
       yield* play.expect(outcome).toHaveText("Update 2 duplicates");
      yield* play.click(button("Confirm import"));
      yield* play.expect(Locator.text("Updated 2 transactions.")).toExist();
      yield* play.expect(HtmlLocator.role("table", { name: "Statement preview" })).toBeAbsent();
    }),
  );
});

it.layer(TestApp(statementUrl), { buildPerTest: true })("Statement import link", (it) => {
  it.effect("loads the statement preview from the URL without opening the picker", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play.expect(HtmlLocator.role("table", { name: "Statement preview" })).toExist();
      yield* play.expect(Locator.text("extracted rows for Credit card")).toExist();
      yield* play.expect(HtmlLocator.role("dialog", { name: "Choose statement" })).toBeAbsent();
      expect(router.location().url).toBe(statementUrl);
    }),
  );
  it.effect("reopens the preview directly after navigating back to the import link", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const preview = HtmlLocator.role("table", { name: "Statement preview" });
      yield* play.expect(preview).toExist();
      yield* router.navigate("/budgets?tab=log");
      yield* play.expect(preview).toBeAbsent();
      yield* router.back;
      yield* play.expect(preview).toExist();
      yield* play.expect(HtmlLocator.role("dialog", { name: "Choose statement" })).toBeAbsent();
    }),
  );
});

it.layer(Layer.mergeAll(
  TestServices(null),
  Router.memory({ routes: PlannerRoute, url: statementUrl }),
  TestHost.layer(),
  testFileImport(true, false, 1000),
), { buildPerTest: true })("Loading a statement preview", (it) => {
  it.effect("disables the statement picker until preview loading finishes", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const choose = button("Choose another statement");
      yield* play.expect(choose).toBeDisabled(true);
      yield* TestClock.adjust("1 second");
      yield* play.expect(choose).toBeDisabled(false);
    }),
  );
});

it.layer(TestApp(accountOnlyStatementUrl), { buildPerTest: true })("Incomplete statement import link", (it) => {
  it.effect("opens the picker with the account preselected when the statement is missing", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const picker = HtmlLocator.role("dialog", { name: "Choose statement" });
      yield* play.expect(Locator.inside(picker, budgetAccountPicker)).toHaveText(/Credit card/);
      yield* play.expect(button("Preview statement")).toHaveAttribute("disabled", "");
    }),
  );
});

it.layer(TestApp("/assets"), { buildPerTest: true })("Assets", (it) => {
  it.effect("stages a file dropped onto the library table", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const uploader = HtmlLocator.role("dialog", { name: "Upload files" });
      yield* play.expect(uploader).toBeAbsent();
      yield* play.drop(HtmlLocator.role("table"), {
        files: [new File(["date,amount"], "Dropped statement.csv", { type: "text/csv" })],
      });
      yield* play.expect(Locator.inside(uploader, Locator.text("Dropped statement.csv"))).toExist();
    }),
  );

  it.effect("opens the Assets uploader from the palette and can switch to statement import", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.expect(HtmlLocator.role("heading", { name: "Assets" })).toExist();
      yield* play.expect(HtmlLocator.role("link", { name: "Assets" })).toHaveAttribute("href", "/assets");
      yield* play.expect(HtmlLocator.role("cell", { name: /November statement/ })).toExist();
      yield* play.click(create);
      yield* play.click(option("Upload files"));
      const router = yield* Router.Router;
      expect(router.location().url).toBe("/assets?upload=1");
      const uploader = HtmlLocator.role("dialog", { name: "Upload files" });
      yield* play.expect(uploader).toExist();
      yield* play.drop(Locator.inside(uploader, HtmlLocator.label("Choose files")), {
        files: [new File(["date,amount"], "New statement.csv", { type: "text/csv" })],
      });
      yield* play.expect(Locator.inside(uploader, Locator.text("New statement.csv"))).toExist();
      yield* play.click(Locator.inside(uploader, button("Close")));
      yield* play.expect(uploader).toBeAbsent();
      yield* play.click(create);
      yield* play.click(statementItem);
      yield* play.click(budgetAccountPicker);
      yield* play.click(HtmlLocator.role("option", { name: "Credit card" }));
      yield* play.click(HtmlLocator.role("combobox", { name: "Choose asset" }));
      yield* play.click(HtmlLocator.role("option", { name: /November statement/ }));
      yield* play.click(button("Preview statement"));
      yield* play.expect(HtmlLocator.role("table", { name: "Statement preview" })).toExist();
      yield* play.expect(create).toExist();
    }),
  );
});

it.layer(TestApp("/budgets?period=2026", false, null, true), { buildPerTest: true })("Budget Overview", (it) => {
  it.effect("switches between spending and cash flow across year and month periods", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const spending = HtmlLocator.role("tab", { name: /Expenses/ });
       const panel = HtmlLocator.role("tabpanel", { name: /Expenses/ });
       const chart = Locator.inside(panel, HtmlLocator.role("region", { name: "Spending by category · Full year 2026" }));
       const accountChart = Locator.inside(panel, HtmlLocator.role("region", { name: "Spending by account · Full year 2026" }));
      const period = HtmlLocator.role("combobox", { name: "Budget period" });
      yield* play.expect(period).toHaveText(/Full year 2026/);
      yield* play.expect(spending).toHaveAttribute("aria-selected", "true");
      yield* play.expect(spending).toHaveText(/Expenses.*\$80\.00/);
      yield* play.expect(Locator.inside(chart, Locator.text("Average monthly expenses: $40.00"))).toBeAbsent();
      yield* play.expect(Locator.inside(chart, Locator.text("Groceries"))).toExist();
        const dining = Locator.inside(chart, button("Dining"));
        const groceries = Locator.inside(chart, button("Groceries"));
        const creditCard = Locator.inside(accountChart, button("Credit card"));
        yield* play.click(dining);
        yield* play.expect(dining).toHaveAttribute("aria-pressed", "true");
        yield* play.expect(creditCard).toHaveAttribute("aria-pressed", "false");
        yield* play.click(groceries);
        yield* play.expect(groceries).toHaveAttribute("aria-pressed", "true");
        yield* play.expect(dining).toHaveAttribute("aria-pressed", "false");
        yield* play.click(groceries);
        yield* play.expect(groceries).toHaveAttribute("aria-pressed", "false");
       yield* play.expect(panel).toHaveText(/Spending by category.*Spending by account/s);
       const cashFlow = HtmlLocator.role("tab", { name: /^Cash Flow/ });
       yield* play.expect(cashFlow).toHaveText(/Cash Flow.*\$100\.00.*Money in: \$20\.00/);
      yield* play.click(cashFlow);
      yield* play.expect(cashFlow).toHaveAttribute("aria-selected", "true");
       yield* play.expect(chart).toBeAbsent();
       yield* play.expect(accountChart).toBeAbsent();
      yield* play.expect(HtmlLocator.role("region", { name: "Cash flow by month · Full year 2026" })).toExist();
       yield* play.expect(Locator.text("Money in: $100.00")).toExist();
      yield* play.expect(Locator.text("Spending: $80.00")).toExist();
       const investing = button("Investing: $0.00");
       yield* play.click(investing);
       yield* play.expect(investing).toHaveAttribute("aria-pressed", "true");
       yield* play.expect(Locator.text("No activity for this selection.")).toExist();
      yield* play.click(period);
      yield* play.click(HtmlLocator.role("option", { name: "November 2026" }));
      yield* play.expect(period).toHaveText(/November 2026/);
       yield* play.expect(cashFlow).toHaveText(/Cash Flow.*\$100\.00.*Money in: \$80\.00/);
       yield* play.expect(HtmlLocator.role("region", { name: "Cash flow · November 2026" })).toExist();
       yield* play.expect(investing).toHaveAttribute("aria-pressed", "false");
      yield* play.click(spending);
      yield* play.expect(spending).toHaveText(/Expenses.*\$20\.00/);
       yield* play.expect(HtmlLocator.role("region", { name: "Spending by category · November 2026" })).toExist();
       yield* play.expect(HtmlLocator.role("region", { name: "Spending by account · November 2026" })).toExist();
    }),
  );
});

it.layer(TestApp("/budgets"), { buildPerTest: true })("Budgets", (it) => {
  it.effect("finds a task by its notes outside the Tasks page and opens it with Enter", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.click(create);
      yield* play.type(paletteSearch, "PRIORITIES");
      yield* play.expect(option("Plan the week")).toExist();
      yield* play.expect(statementItem).toBeAbsent();
      yield* play.keydown(paletteSearch, "Enter");
      yield* play.expect(palette).toBeAbsent();
      expect((yield* Router.Router).location().url).toBe("/tasks/scheduled-task/edit");
    }),
  );
  it.effect("opens and closes the statement picker without leaving the log", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.expect(HtmlLocator.role("heading", { name: "Budgets" })).toExist();
       yield* play.expect(Locator.text("No expenses or refunds recorded for this period.")).toExist();
      const log = HtmlLocator.role("tab", { name: "Transactions" });
      yield* play.click(log);
      yield* play.expect(log).toHaveAttribute("aria-selected", "true");
       yield* play.expect(Locator.text("No transactions yet. Import a statement to get started.")).toExist();
       yield* play.click(Locator.inside(Locator.tag("header"), create));
       for (const name of ["New task", "New workout", "New habit", "New project", "New time block"]) {
         yield* play.expect(option(name)).toExist();
       }
       yield* play.click(statementItem);
      const router = yield* Router.Router;
      expect(router.location().url).toBe("/budgets?tab=log");
       const picker = HtmlLocator.role("dialog", { name: "Choose statement" });
       const chooseFile = Locator.inside(picker, HtmlLocator.label("Choose file"));
       yield* play.expect(chooseFile).toExist();
       yield* play.expect(Locator.inside(picker, button("Add account"))).toBeAbsent();
       yield* play.expect(button("Preview statement")).toHaveAttribute("disabled", "");
        yield* play.click(Locator.inside(picker, budgetAccountPicker));
        const creditCard = HtmlLocator.role("option", { name: "Credit card" });
        yield* play.expect(Locator.inside(creditCard, Locator.attr("width", "15"))).toExist();
        yield* play.click(creditCard);
        yield* play.expect(Locator.inside(budgetAccountPicker, Locator.attr("width", "15"))).toExist();
       const upload = HtmlLocator.role("dialog", { name: "Upload asset" });
       yield* play.expect(upload).toBeAbsent();
       yield* play.drop(chooseFile, {
         files: [new File(["date,description,amount"], "statement.csv", { type: "text/csv" })],
        });
        yield* play.expect(upload).toExist();
        yield* play.expect(picker).toHaveAttribute("data-nested-dialog-open", "");
        yield* play.expect(upload).toHaveAttribute("data-nested", "");
        yield* play.expect(Locator.inside(upload, Locator.text("statement.csv"))).toExist();
        yield* play.click(Locator.inside(upload, button("Cancel")));
        yield* play.expect(upload).toBeAbsent();
        yield* play.expect(Locator.and(picker, Locator.attr("data-nested-dialog-open"))).toBeAbsent();
       yield* play.expect(Locator.inside(picker, budgetAccountPicker)).toHaveText(/Credit card/);
      yield* play.click(Locator.inside(picker, button(/^Close$/)));
      expect(router.location().url).toBe("/budgets?tab=log");
      yield* play.expect(log).toHaveAttribute("aria-selected", "true");
    }),
  );
  it.effect("picks an existing statement from the same asset input as uploads", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
       yield* play.click(create);
      yield* play.click(statementItem);
      yield* play.click(HtmlLocator.role("combobox", { name: "Choose asset" }));
      yield* play.click(HtmlLocator.role("option", { name: /November statement/ }));
      yield* play.expect(button("Preview statement")).toHaveAttribute("disabled", "");
      yield* play.click(budgetAccountPicker);
      yield* play.click(HtmlLocator.role("option", { name: "Credit card" }));
      yield* play.click(button("Remove asset: November statement"));
      yield* play.expect(button("Preview statement")).toHaveAttribute("disabled", "");
    }),
  );
  it.effect("reviews imported rows in the data table and overrides a suggested category", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play.click(HtmlLocator.role("tab", { name: "Transactions" }));
       yield* play.click(create);
      yield* play.click(statementItem);
      yield* play.click(budgetAccountPicker);
      yield* play.click(HtmlLocator.role("option", { name: "Credit card" }));
      yield* play.click(HtmlLocator.role("combobox", { name: "Choose asset" }));
      yield* play.click(HtmlLocator.role("option", { name: /November statement/ }));
      yield* play.click(button("Preview statement"));
      const table = HtmlLocator.role("table", { name: "Statement preview" });
      const picker = HtmlLocator.role("dialog", { name: "Choose statement" });
       yield* play.expect(picker).toBeAbsent();
         yield* play.expect(Locator.inside(table, Locator.text("Skip duplicate"))).toExist();
       yield* play.expect(Locator.inside(table, HtmlLocator.role("cell", { name: "Store 9" }))).toExist();
       expect(router.location().url).toBe(statementUrl);
       yield* play.expect(Locator.inside(
         breadcrumb,
         HtmlLocator.role("link", { name: "Budgets" }),
       )).toHaveAttribute("href", "/budgets?tab=log");
      yield* play.click(button("Choose another statement"));
      yield* play.expect(picker).toExist();
      yield* play.click(Locator.inside(picker, button(/^Close$/)));
      yield* play.expect(picker).toBeAbsent();
      yield* play.expect(table).toExist();
      yield* play.expect(button("Confirm import")).toExist();
      yield* play.expect(button("Edit: Starbucks (row 1)")).toBeAbsent();
      const rowActions = button("Actions: Starbucks (row 1)");
      const edit = HtmlLocator.role("menuitem", { name: "Edit" });
      const editor = HtmlLocator.role("dialog", { name: "Edit transaction" });
      yield* play.click(rowActions);
      yield* play.click(edit);
      yield* play.expect(editor).toExist();
       const category = (name: string) => Locator.inside(editor, HtmlLocator.role("checkbox", { name }));
       yield* play.click(category("Groceries"));
      yield* play.click(button("Cancel"));
      yield* play.expect(Locator.inside(table, Locator.text("Dining"))).toExist();
      yield* play.click(rowActions);
      yield* play.click(edit);
       yield* play.click(category("Dining"));
       yield* play.click(category("Software"));
       yield* play.click(category("Subscription"));
      yield* play.click(HtmlLocator.role("combobox", { name: "Transaction type" }));
      yield* play.click(HtmlLocator.role("option", { name: "Transfer" }));
      yield* play.click(button("Save changes"));
      yield* play.expect(editor).toBeAbsent();
       const categories = Locator.inside(table, button("View all items: Starbucks (row 1)"));
       yield* play.expect(categories).toHaveText(/Software.*Subscription/);
       yield* play.expect(Locator.inside(categories, Locator.attr("width", "12"))).toExist();
       yield* play.click(HtmlLocator.role("checkbox", { name: "Select all rows on this page" }));
       yield* play.click(HtmlLocator.role("checkbox", { name: "Select row: Starbucks (row 1)" }));
       yield* play.expect(Locator.text("1 of 11")).toExist();
       const transfer = Locator.inside(table, HtmlLocator.role("cell", { name: "Transfer" }));
       yield* play.expect(Locator.inside(transfer, Locator.tag("svg"))).toExist();
      yield* play.click(button("Confirm import"));
      yield* play.expect(Locator.text("Imported 1 transaction.")).toExist();
      yield* play.expect(table).toBeAbsent();
      yield* play.expect(HtmlLocator.role("tab", { name: "Transactions" })).toHaveAttribute("aria-selected", "true");
      expect(router.location().url).toBe("/budgets?tab=log");
    }),
  );
  it.effect("adds an account and shows its URL as a link in Accounts", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
       yield* play.click(create);
       yield* play.click(option("New account"));
      const dialog = HtmlLocator.role("dialog", { name: "Add account" });
      yield* play.expect(dialog).toExist();
      yield* play.expect(Locator.inside(dialog, HtmlLocator.role("heading", { name: "New account" }))).toBeAbsent();
      yield* play.type(HtmlLocator.label("Name"), "Day-to-day savings");
      yield* play.type(HtmlLocator.label("Notes"), "Monthly statements");
      yield* play.type(HtmlLocator.label("URL"), "https://example.com/statements");
      yield* play.click(button("Save account"));
      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(HtmlLocator.role("tab", { name: "Accounts" })).toHaveAttribute("aria-selected", "true");
      const table = HtmlLocator.role("table", { name: "Accounts" });
      yield* play.expect(Locator.inside(table, HtmlLocator.role("cell", { name: "Day-to-day savings" }))).toExist();
      yield* play.expect(Locator.inside(table, HtmlLocator.role("cell", { name: "Monthly statements" }))).toExist();
      const url = Locator.inside(table, HtmlLocator.role("link", { name: "https://example.com/statements" }));
      yield* play.expect(url).toHaveAttribute("href", "https://example.com/statements");
      yield* play.expect(url).toHaveAttribute("target", "_blank");
      yield* play.click(button("Actions: Day-to-day savings"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "View details" }));
      const details = HtmlLocator.role("dialog", { name: "Day-to-day savings" });
      yield* play.expect(Locator.inside(details, HtmlLocator.role("link", { name: "Open account URL" })))
        .toHaveAttribute("href", "https://example.com/statements");
    }),
  );
  it.effect("edits an account, shows its logo beside its name, and removes it", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.click(HtmlLocator.role("tab", { name: "Accounts" }));
      yield* play.click(button("Actions: Credit card"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
      const dialog = HtmlLocator.role("dialog", { name: "Edit account" });
      yield* play.expect(dialog).toExist();
      const name = Locator.inside(dialog, HtmlLocator.label("Name"));
      yield* play.expect(name).toHaveValue("Credit card");
      yield* play.type(name, "Travel card");
       yield* play.type(Locator.inside(dialog, HtmlLocator.label("Notes")), "Foreign purchases");
       yield* play.type(Locator.inside(dialog, HtmlLocator.label("URL")), "https://example.com/travel");
       yield* play.drop(Locator.inside(dialog, HtmlLocator.label("Choose file")), {
         files: [new File(["fixture"], "new-logo.png", { type: "image/png" })],
       });
       const upload = HtmlLocator.role("dialog", { name: "Upload asset" });
       yield* play.expect(dialog).toHaveAttribute("data-nested-dialog-open", "");
       yield* play.expect(upload).toHaveAttribute("data-nested", "");
       yield* play.click(Locator.inside(upload, button("Cancel")));
       yield* play.expect(upload).toBeAbsent();
       yield* play.expect(Locator.and(dialog, Locator.attr("data-nested-dialog-open"))).toBeAbsent();
       const chooseLogo = HtmlLocator.role("combobox", { name: "Choose logo" });
      yield* play.click(Locator.inside(dialog, chooseLogo));
      yield* play.expect(HtmlLocator.role("option", { name: /November statement/ })).toBeAbsent();
      const logoOption = HtmlLocator.role("option", { name: /Bank\.png/ });
      const src = `/api/assets/${logoAssetId}/file`;
      const previewSrc = `${src}?v=${Date.parse("2026-12-01T00:00:00.000Z")}`;
      yield* play.expect(Locator.inside(logoOption, Locator.tag("img"))).toHaveAttribute("src", previewSrc);
      yield* play.click(logoOption);
      yield* play.expect(Locator.inside(dialog, Locator.tag("img"))).toHaveAttribute("src", previewSrc);
      yield* play.click(button("Save account"));
      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(HtmlLocator.role("cell", { name: "Travel card" })).toExist();
      yield* play.expect(HtmlLocator.role("cell", { name: "Foreign purchases" })).toExist();
      yield* play.expect(HtmlLocator.role("cell", { name: "https://example.com/travel" })).toExist();
      const log = HtmlLocator.role("tab", { name: "Transactions" });
      yield* play.click(log);
      const accountCell = HtmlLocator.role("cell", { name: "Travel card" });
      const logo = Locator.inside(accountCell, Locator.tag("img"));
      yield* play.expect(accountCell).toExist();
      yield* play.expect(logo).toHaveAttribute("src", src);
      yield* play.click(HtmlLocator.role("tab", { name: "Accounts" }));
      yield* play.click(button("Actions: Travel card"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
      yield* play.click(Locator.inside(dialog, button("Remove asset: Bank.png")));
      yield* play.click(button("Save account"));
      yield* play.click(log);
      yield* play.expect(accountCell).toExist();
      yield* play.expect(logo).toBeAbsent();
    }),
  );
});

it.layer(TestApp("/workouts"), { buildPerTest: true })("Workouts", (it) => {
  it.effect("finds notes and projects globally and keeps the active project for task shortcuts", () =>
    Effect.gen(function* () {
      const { notes } = yield* Fixture;
      yield* Ref.set(notes, [{ id: "agenda", name: "Retro", description: textDocument("Team meeting") }]);
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play.press("t", { editable: true });
      yield* play.expectIgnored();
      yield* play.press("t", { modal: true });
      yield* play.expectIgnored();
      yield* play.press("k", { meta: true });
      yield* play.type(paletteSearch, "meeting");
      yield* play.click(option("Retro"));
      expect(router.location().url).toBe("/notes/agenda");
      yield* play.press("k", { meta: true, editable: true });
      yield* play.expect(dialog("Insert reference")).toBeAbsent();
      yield* play.type(paletteSearch, "focus");
      yield* play.click(option("Focus"));
      expect(router.location().url).toBe("/projects/focus");
      yield* play.press("t");
      const task = dialog("Add task");
      yield* play.expect(Locator.inside(task, HtmlLocator.role("combobox", { name: "Project" }))).toHaveText("Focus");
      yield* play.press("p", { modal: true });
      yield* play.expectIgnored();
      yield* play.expect(task).toExist();
    }),
  );

  it.effect("searches actions with Cmd+K or Ctrl+K without interrupting a dialog", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.expect(create).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
      yield* play.press("k");
      yield* play.expectIgnored();
      yield* play.expect(palette).toBeAbsent();
      yield* play.press("k", { meta: true });
      yield* play.type(paletteSearch, "nonexistent");
      yield* play.expect(Locator.text("No results found.")).toExist();
      yield* play.click(Locator.inside(palette, button("Close")));
      yield* play.expect(palette).toBeAbsent();
      yield* play.press("k", { ctrl: true });
      yield* play.expect(paletteSearch).toHaveValue("");
      yield* play.type(paletteSearch, "workout new");
      yield* play.keydown(paletteSearch, "Enter");
      yield* play.expect(HtmlLocator.role("dialog", { name: "Add workout" })).toExist();
      yield* play.press("k", { meta: true, modal: true });
      yield* play.expectIgnored();
      yield* play.expect(palette).toBeAbsent();
    }),
  );
  it.effect("opens Apple Health import inside Add Workout and discards a staged ZIP when going back", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      yield* play.click(create);
       yield* play.click(option("New workout"));
       const editor = HtmlLocator.role("dialog", { name: "Add workout" });
       const appleHealth = button("Import Apple Health");
       const activity = Locator.inside(editor, HtmlLocator.role("combobox", { name: "Activity" }));
       yield* play.click(activity);
       yield* play.click(HtmlLocator.role("option", { name: "Swimming" }));
       yield* play.click(Locator.inside(editor, appleHealth));
       const importer = HtmlLocator.role("dialog", { name: "Import Apple Health" });
       yield* play.expect(editor).toHaveAttribute("data-nested-dialog-open", "");
       yield* play.expect(importer).toHaveAttribute("data-nested", "");
      yield* play.drop(Locator.inside(importer, HtmlLocator.label("Choose file")), {
        files: [new File(["fixture"], "export.zip", { type: "application/zip" })],
      });
       yield* play.expect(Locator.inside(importer, appleHealth)).toExist();
       yield* play.click(button("Back to workout"));
       yield* play.expect(importer).toBeAbsent();
       yield* play.expect(Locator.and(editor, Locator.attr("data-nested-dialog-open"))).toBeAbsent();
       yield* play.expect(activity).toHaveText("Swimming");
       // TestHost doesn't run the browser's transition mounts.
       const entry = [...play.root.log()].reverse().find((entry) => "component" in entry && entry.component === AddWorkoutDialog);
       const dialog = entry && "instance" in entry && play.root.instance(entry.instance);
       if (!dialog) throw new Error("Add workout dialog unmounted before the importer exited");
       yield* dialog.dispatch({ _tag: "ImportExited" });
       yield* play.click(Locator.inside(editor, appleHealth));
       yield* play.expect(Locator.inside(importer, appleHealth)).toBeAbsent();
       yield* play.click(Locator.inside(importer, button("Close")));
       yield* play.expect(importer).toBeAbsent();
       yield* play.expect(activity).toHaveText("Swimming");
    }),
  );
  it.effect(
    "shows the overview and updates trends for the selected filters",
    () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        yield* play.expect(HtmlLocator.role("heading", { name: "Workouts" })).toExist();
         yield* play.expect(create).toExist();
         yield* play.expect(button("Import")).toBeAbsent();
        yield* play.expect(HtmlLocator.role("link", { name: "Menu" })).toBeAbsent();
        yield* play.expect(Locator.text("Workouts this week")).toExist();
        yield* play.expect(Locator.text("Distance this week")).toExist();
        yield* play.expect(Locator.text("Current running pace")).toExist();
        yield* play.expect(HtmlLocator.role("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
        for (const name of ["Overview", "Log", "Pace", "Distance", "Duration"]) {
          const tab = HtmlLocator.role("tab", { name });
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
        yield* play.expect(chart).toExist();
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

interface Traffic {
  timelineReads: number; taskReads: number; habitReads: number; workoutReads: number; writes: number;
  failTimeline: boolean; failAccounts: boolean;
}

class MutationTraffic extends Context.Service<MutationTraffic, Ref.Ref<Traffic>>()("MutationTraffic") {
  static readonly layer = Layer.effect(this, Ref.make<Traffic>({
    timelineReads: 0, taskReads: 0, habitReads: 0, workoutReads: 0, writes: 0,
    failTimeline: false, failAccounts: false,
  }));
}

const CommandTestClient = Layer.effect(
  LifePlannerApiClient,
  Effect.gen(function* () {
    const traffic = yield* MutationTraffic;
    const completedHabit = yield* Ref.make(true);
    const habitAttempts = yield* Ref.make(0);
    const taskAttempts = yield* Ref.make(0);
    const completedTasks = yield* Ref.make<ReadonlySet<string>>(new Set());
    const accounts = yield* Ref.make<readonly (typeof BudgetAccount.Type)[]>([]);
    const inboxTask = {
      id: "inbox-task",
      title: "Send notes",
      date: null,
      notes: emptyDescription,
      status: "todo",
      type: null,
      projectId: null,
    };
    const scheduledTask = initial.days[0]!.tasks[0]!;
    const scheduledDate = yield* Ref.make(scheduledTask.date);
    const task = {
      id: "task",
      title: "Draft agenda",
      date: null,
      notes: emptyDescription,
      status: "todo",
      type: null,
      projectId: null,
    };
    const client = HttpClient.make((request, url) =>
      Effect.gen(function* () {
        const response = (body: unknown, status = 200) =>
          HttpClientResponse.fromWeb(request, Response.json(body, { status }));
        if (request.method === "GET" && url.pathname === "/api/budgets/transactions") {
          return response([]);
        }
        if (url.pathname === "/api/budgets/accounts") {
          if (request.method === "GET") {
            if ((yield* Ref.get(traffic)).failAccounts) return response({}, 500);
            return response(yield* Ref.get(accounts));
          }
          if (request.method === "POST" && request.body._tag === "Uint8Array") {
            const payload = yield* Schema.decodeEffect(Schema.fromJsonString(NewBudgetAccount))(
              new TextDecoder().decode(request.body.body),
            ).pipe(Effect.orDie);
            if (payload.name === "Credit card") {
              return response({ _tag: "BudgetImportError", message: "An account with that name already exists." }, 400);
            }
            const account = { ...payload, id: "5beec2c8-96f9-427c-bc62-f2378ea17182" };
            yield* Ref.update(accounts, (rows) => [...rows, account]);
            return response(account);
          }
        }
        if (request.method === "GET" && url.pathname === "/api/timeline") {
          const { failTimeline } = yield* Ref.updateAndGet(traffic, (state) => ({
            ...state,
            timelineReads: state.timelineReads + 1,
          }));
          return failTimeline ? response({}, 500) : response({ projects: [], blocks: [] });
        }
        if (request.method === "GET" && url.pathname === "/api/habits/schedule") {
          yield* Ref.update(traffic, (state) => ({ ...state, habitReads: state.habitReads + 1 }));
          const completed = yield* Ref.get(completedHabit);
          return response(initial.days.filter(({ date }) => date === monday)
            .flatMap(({ habits }) => habits.map((entry) => ({ ...entry, completed }))));
        }
        if (request.method === "GET" && url.pathname === "/api/workouts/schedule") {
          yield* Ref.update(traffic, (state) => ({ ...state, workoutReads: state.workoutReads + 1 }));
          return response([
            { date: monday, workouts: initial.overview?.trends.slice(0, 1) ?? [] },
            { date: tuesday, workouts: [] },
          ]);
        }
        if (request.method === "GET" && url.pathname === "/api/workouts/overview") {
          return response(initial.overview);
        }
         if (request.method === "GET" && url.pathname === "/api/tasks") {
          const { writes } = yield* Ref.updateAndGet(traffic, (state) => ({
            ...state,
            taskReads: state.taskReads + 1,
          }));
          if ((yield* Ref.get(taskAttempts)) > 0) yield* Effect.sleep("1 second");
           const completedIds = yield* Ref.get(completedTasks);
           const scheduledDone = completedIds.has(scheduledTask.id);
           return response([
             completedIds.has(inboxTask.id)
               ? { ...inboxTask, status: "done", date: monday }
               : inboxTask,
             { ...scheduledTask, date: yield* Ref.get(scheduledDate), status: scheduledDone ? "done" : "todo" },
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
        if (request.method === "PATCH" && request.body._tag === "Uint8Array") {
          if (url.pathname === "/api/workouts/first-run") {
            yield* Effect.sleep("1 second");
            return response({}, 500);
          }
          const target = [inboxTask, scheduledTask].find(
            ({ id }) => url.pathname === `/api/tasks/${id}`,
          );
          if (target) {
            const attempt = yield* Ref.updateAndGet(taskAttempts, (count) => count + 1);
            yield* Effect.sleep("1 second");
            if (target.id === scheduledTask.id && attempt === 1) return response({}, 500);
            const update = yield* Schema.decodeEffect(Schema.fromJsonString(UpdateTaskRequest.fields.payload))(
              new TextDecoder().decode(request.body.body),
            ).pipe(Effect.orDie);
            if (target.id === scheduledTask.id && update.date !== undefined) {
              yield* Ref.set(scheduledDate, update.date);
              return response({ ...target, date: update.date });
            }
            yield* Ref.update(completedTasks, (ids) => new Set([...ids, target.id]));
             return response({ ...target, status: "done", date: target.date ?? monday });
          }
        }
        if (request.method === "POST" && url.pathname === "/api/tasks") {
          const { writes } = yield* Ref.updateAndGet(traffic, (state) => ({
            ...state,
            writes: state.writes + 1,
          }));
          yield* Effect.sleep("1 second");
          return writes === 1 ? response({}, 500) : response(task);
        }
        return response({}, 404);
      }),
    );
    return yield* HttpApiClient.make(LifePlannerApi, {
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

  it.effect("shows a new task immediately, restores the draft on failure and refreshes only tasks", () =>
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
      yield* play.click(create);
      yield* play.click(option("New task"));
      yield* play.type(Locator.inside(dialog("Add task"), HtmlLocator.label("Title")), "Draft agenda");
      yield* submit;
      yield* play.expect(dialog("Add task")).toBeAbsent();
      yield* play.expect(button("Draft agenda")).toExist();
      yield* TestClock.adjust("1 second");
      yield* play.expect(button("Draft agenda")).toBeAbsent();
      yield* play.expect(Locator.inside(dialog("Add task"), HtmlLocator.label("Title"))).toHaveValue("Draft agenda");
      yield* play.expect(Locator.inside(dialog("Add task"), HtmlLocator.role("alert"))).toBeAbsent();
      yield* play.click(button("Task not saved"));
      yield* play.expect(HtmlLocator.role("tooltip")).toHaveText(/could not be saved/);
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, writes: 1 });
      yield* submit;
      yield* play.expect(button("Draft agenda")).toExist();
      yield* TestClock.adjust("1 second");
      yield* play.expect(button("Draft agenda")).toExist();
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, writes: 2 });
    }),
  );

  it.effect("keeps the draft open and sends no request for an invalid task form", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const traffic = yield* MutationTraffic;
      yield* play.click(create);
      yield* play.click(option("New task"));
      const form = HtmlLocator.role("form", { name: "Add task form" });
      const title = Locator.inside(form, HtmlLocator.label("Title"));
      const draft = " ".repeat(3);
      yield* play.type(title, draft);
      yield* play.fire(form, "submit", {
        fields: { title: draft },
        entries: [["title", draft]],
      });
      yield* play.expect(Locator.inside(dialog("Add task"), HtmlLocator.role("alert"))).toBeAbsent();
      yield* play.click(button("Task not saved"));
      yield* play.expect(HtmlLocator.role("tooltip")).toHaveText("Check the entered values and try again.");
      yield* play.expect(title).toHaveValue(draft);
      expect((yield* Ref.get(traffic)).writes).toBe(0);
    }),
  );

  it.effect("shows workout stats even when the timeline query fails", () =>
    Effect.gen(function* () {
      const traffic = yield* MutationTraffic;
      const router = yield* Router.Router;
      yield* Ref.update(traffic, (state) => ({ ...state, failTimeline: true }));
      yield* router.navigate("/workouts");
      const play = yield* playApp;
      yield* play.expect(Locator.text("Workouts this week", { exact: true })).toExist();
      yield* play.expect(Locator.text("Could not load the timeline.", { exact: true })).toBeAbsent();
      expect((yield* Ref.get(traffic)).timelineReads).toBe(1);
    }),
  );

  it.effect("retries a failed budget accounts query from the accounts tab", () =>
    Effect.gen(function* () {
      const traffic = yield* MutationTraffic;
      const router = yield* Router.Router;
      yield* Ref.update(traffic, (state) => ({ ...state, failAccounts: true }));
      yield* router.navigate("/budgets?tab=accounts");
      const play = yield* playApp;
      const retry = button("Retry accounts");
      yield* play.expect(Locator.text("Could not load budget accounts.", { exact: true })).toExist();
      yield* Ref.update(traffic, (state) => ({ ...state, failAccounts: false }));
      yield* play.click(retry);
      yield* play.expect(retry).toBeAbsent();
      yield* play.expect(Locator.text("No accounts yet.")).toExist();
    }),
  );

  it.effect("shows a typed account creation error and refreshes the account list after a successful retry", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      yield* router.navigate("/budgets?tab=accounts");
      const play = yield* playApp;
      yield* play.click(create);
      yield* play.click(option("New account"));
      const form = dialog("Add account");
      const name = Locator.inside(form, HtmlLocator.label("Name"));
      const save = Locator.inside(form, button("Save account"));
      yield* play.type(name, "Credit card");
      yield* play.click(save);
      yield* play.expect(Locator.and(
        Locator.inside(form, HtmlLocator.role("alert")),
        Locator.text("An account with that name already exists."),
      )).toExist();
      yield* play.type(name, "Travel card");
      yield* play.click(save);
      yield* play.expect(form).toBeAbsent();
      yield* play.expect(HtmlLocator.role("cell", { name: "Travel card" })).toExist();
    }),
  );

  it.effect("updates habit completion immediately and rolls back a failed save", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      const play = yield* playApp;
      const checkbox = HtmlLocator.role("checkbox", { name: "Complete Read" });
      yield* play.expect(Locator.and(checkbox, Locator.className("size-6"))).toExist();
      yield* play.expect(Locator.inside(taskStatusButton("Plan the week"), Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(checkbox, Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(button("Read"), Locator.tag("svg"))).toBeAbsent();
      yield* play.expect(checkbox).toBeChecked();
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked(false);
      yield* play.expect(checkbox).toHaveAttribute("aria-readonly", "true");
      yield* play.expect(taskStatusButton("Plan the week")).toBeDisabled(false);
      yield* TestClock.adjust("1 second");
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);
      yield* play.expect(checkbox).toBeChecked();
      yield* play.click(checkbox);
      yield* play.expect(checkbox).toBeChecked(false);
      yield* TestClock.adjust("1 second");
      yield* play.expect(checkbox).toBeChecked(false);
    }),
  );

  it.effect("moves a calendar task immediately and only rolls back on failure", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const router = yield* Router.Router;
      yield* router.navigate("/calendar?month=2026-08");
      const play = yield* playApp;
      const task = taskStatusButton("Plan the week");
      const habit = HtmlLocator.role("checkbox", { name: "Complete Read" });
      const createButtons = [create, button("Create for Tuesday, August 18, 2026")];

      yield* play.mounted(TrackRecordDrag, scheduledTaskDrag(tuesday));
      for (const createButton of createButtons) {
        yield* play.expect(createButton).toBeDisabled(false);
      }
      yield* play.expect(Locator.inside(taskZone(monday), task)).toBeAbsent();
      yield* play.expect(Locator.inside(taskZone(tuesday), task)).toExist();
      const readOnly = Locator.attr("aria-readonly", "true");
      yield* play.expect(task).toBeDisabled();
      yield* play.expect(Locator.and(habit, readOnly)).toBeAbsent();
      yield* play.expect(task).toHaveAttribute("aria-description", "To do");
      const pendingTask = Locator.inside(taskZone(tuesday), button("Plan the week"));
      yield* play.expect(pendingTask).toHaveAttribute("aria-disabled", "true");
      yield* play.expect(Locator.attr(Sortable.item, recordKey("task", "scheduled-task"))).toBeAbsent();
      yield* play.click(createButtons[1]!);
      yield* play.click(option("New task"));
      yield* play.expect(dialog("Add task")).toExist();

      yield* TestClock.adjust("1 second");
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);
      yield* play.expect(dialog("Add task")).toExist();
      yield* play.click(button("Close"));
      yield* play.expect(Locator.inside(taskZone(monday), task)).toExist();
      yield* play.expect(task).toBeDisabled(false);

      yield* play.mounted(TrackRecordDrag, scheduledTaskDrag(tuesday));
      yield* play.expect(Locator.inside(taskZone(tuesday), task)).toExist();
      yield* TestClock.adjust("1 second");
      yield* play.expect(Locator.inside(taskZone(tuesday), task)).toExist();

      yield* TestClock.adjust("1 second");
      yield* play.expect(Locator.inside(taskZone(tuesday), task)).toExist();
      yield* play.expect(Locator.inside(taskZone(monday), task)).toBeAbsent();
      yield* play.expectMount(TrackRecordDrag({ disabled: false, pending: [] }));
      for (const createButton of createButtons) {
        yield* play.expect(createButton).toBeDisabled(false);
      }
    }),
  );

  it.effect("moves a week workout immediately and restores it if the save fails", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(mondayNoon);
      const router = yield* Router.Router;
      yield* router.navigate(`/week?week=${monday}`);
      const play = yield* playApp;
      const source = Locator.inside(taskZone(monday), button("Running"));
      const destination = Locator.inside(taskZone(tuesday), button("Running"));
      yield* play.mounted(TrackRecordDrag, {
        _tag: "Dropped",
        id: recordKey("workout", "first-run"),
        from: { list: monday, index: 1 },
        to: { list: tuesday, index: 0 },
      });
      yield* play.expect(destination).toExist();
      yield* play.expect(source).toBeAbsent();

      yield* TestClock.adjust("1 second");
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);
      yield* play.expect(source).toExist();
      yield* play.expect(destination).toBeAbsent();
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
      const status = taskStatusButton("Plan the week");
      yield* play.expect(status).toHaveAttribute("aria-description", "To do");
      yield* play.click(status);
      yield* play.expect(statusChoice("To do")).toHaveAttribute("aria-selected", "true");
      yield* play.click(statusChoice("Done"));
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* play.expect(status).toBeDisabled();
      yield* TestClock.adjust("1 second");
      yield* play.expect(status).toHaveAttribute("aria-description", "To do");
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(/could not be saved/);

      yield* play.click(status);
      yield* play.click(statusChoice("Done"));
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* TestClock.adjust("1 second");
      yield* play.expect(status).toBeDisabled(false);
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* TestClock.adjust("1 second");
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent();
      const { taskReads, timelineReads, habitReads, workoutReads, writes } = yield* Ref.get(traffic);
      expect(taskReads).toBeGreaterThan(before.taskReads);
      expect({ timelineReads, habitReads, workoutReads, writes }).toEqual({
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
      const status = taskStatusButton("Send notes");
      yield* play.expect(status).toHaveAttribute("aria-description", "To do");
      yield* play.click(status);
      yield* play.click(statusChoice("Done"));
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* TestClock.adjust("1 second");
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* TestClock.adjust("1 second");
      yield* play.expect(status).toBeAbsent();
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, taskReads: 2 });

      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      expect(yield* Ref.get(traffic)).toMatchObject({ timelineReads: 1, taskReads: 2 });
    }),
  );
});

it.layer(TestApp("/"), { buildPerTest: true })("Planner", (it) => {
  it.effect("shows invalid task edits on the sync icon without an inline alert", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const { actions } = yield* Fixture;
      yield* router.navigate(`/day?day=${monday}`);
      yield* play.click(button("Plan the week"));
      const editor = dialog("Edit task");
      yield* play.type(Locator.inside(editor, HtmlLocator.label("Title")), " ");
      yield* TestClock.adjust("1 second");
      yield* play.expect(Locator.inside(editor, HtmlLocator.role("alert"))).toBeAbsent();
      yield* play.click(Locator.inside(editor, button("Unsaved changes")));
      yield* play.expect(HtmlLocator.role("tooltip")).toHaveText("Check the task title and notes.");
      expect(yield* Ref.get(actions)).toEqual([]);
    }),
  );

  it.effect("keeps a scheduled task visible on the dashboard after marking it in progress", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* router.navigate(`/day?day=${monday}`);
      yield* play.click(taskStatusButton("Plan the week"));
      yield* play.click(statusChoice("In progress"));
      yield* play.expect(taskStatusButton("Plan the week")).toHaveAttribute("aria-description", "In progress");
      yield* router.navigate("/tasks/scheduled-task/edit");
      const status = HtmlLocator.role("combobox", { name: "Status" });
      const type = HtmlLocator.role("combobox", { name: "Type" });
      yield* play.expect(type).toHaveText("No type");
      yield* play.click(type);
      yield* play.click(HtmlLocator.role("option", { name: "Improvement" }));
      yield* TestClock.adjust("1 second");
      yield* router.navigate("/");
      yield* play.expect(Locator.inside(HtmlLocator.role("region", { name: "In progress" }), button("Plan the week"))).toExist();
      yield* router.navigate("/tasks/scheduled-task/edit");
      yield* play.expect(status).toHaveText("In progress");
      yield* play.expect(type).toHaveText("Improvement");
      yield* play.click(type);
      yield* play.click(HtmlLocator.role("option", { name: "No type" }));
      yield* TestClock.adjust("1 second");
      yield* router.navigate("/");
      const task = Locator.inside(HtmlLocator.role("region", { name: "In progress" }), button("Plan the week"));
      yield* play.expect(task).toHaveAttribute("aria-description", "In progress");
    }),
  );
  it.effect("edits a task when project data is unavailable", () =>
    Effect.gen(function* () {
      const { timelineUnavailable, actions } = yield* Fixture;
      yield* Ref.set(timelineUnavailable, true);
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* router.navigate("/tasks/scheduled-task/edit");

      const form = HtmlLocator.role("form", { name: "Edit task form" });
      const title = Locator.inside(form, HtmlLocator.label("Title"));
      yield* play.expect(title).toHaveValue("Plan the week");
      yield* play.expect(Locator.inside(form, HtmlLocator.role("alert"))).toHaveText("Could not load the timeline.");
      yield* play.type(title, "Plan the month");
      yield* TestClock.adjust("1 second");
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.UpdateTask({ id: "scheduled-task", payload: { title: "Plan the month" } }),
      );
    }),
  );

  it.effect("keeps a focused task title unchanged when autosave trims it", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const { actions } = yield* Fixture;
      yield* router.navigate("/tasks/scheduled-task/edit");

      const title = HtmlLocator.label("Title");
      yield* play.focus(title);
      yield* play.type(title, "Plan the next ");
      yield* TestClock.adjust("1 second");
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.UpdateTask({ id: "scheduled-task", payload: { title: "Plan the next" } }),
      );
      yield* play.expect(title).toHaveValue("Plan the next ");
      yield* play.blur(title);
      yield* play.expect(title).toHaveValue("Plan the next");
    }),
  );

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
      yield* play.expect(Locator.inside(projects, button("Read a book"))).toExist();
      yield* play.expect(Locator.inside(projects, button("Focus"))).toExist();
      yield* play.click(Locator.inside(projects, button("Add project")));
      yield* play.expect(dialog("Add project")).toExist();
      yield* play.expect(HtmlLocator.label("Name")).toExist();
      const iconPicker = HtmlLocator.role("combobox", { name: "Choose project icon" });
      const settings = button("Additional settings");
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "false");
      yield* play.expect(iconPicker).toBeAbsent();
      yield* play.click(settings);
      yield* play.expect(iconPicker).toHaveAttribute("title", "folder-open");
      yield* play.click(iconPicker);
      yield* play.expect(Locator.attr("placeholder", "Search icons")).toExist();
      yield* play.keydown(Locator.attr("placeholder", "Search icons"), "Escape");
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "true");
      for (const field of ["Color", "Daily target (minutes)", "Weekly target (minutes)"]) {
        yield* play.expect(HtmlLocator.label(field)).toExist();
      }
      yield* play.expect(HtmlLocator.role("combobox", { name: "Target type" })).toExist();
      yield* play.click(settings);
      yield* play.expect(settings).toHaveAttribute("aria-expanded", "false");
      const status = HtmlLocator.role("combobox", { name: "Status" });
       const statusIcon = Locator.tag("svg");
       yield* play.expect(Locator.inside(status, statusIcon)).toExist();
      yield* play.click(status);
       for (const name of ["To do", "In progress", "Done"]) {
        yield* play.expect(
          Locator.inside(HtmlLocator.role("option", { name }), statusIcon),
        ).toExist();
      }
       yield* play.click(HtmlLocator.role("option", { name: "To do" }));
       yield* play.click(button("Close"));
       const rowStatus = HtmlLocator.role("combobox", { name: "Status for Read a book" });
       yield* play.click(rowStatus);
       yield* play.expect(statusChoice("In progress")).toHaveAttribute("aria-selected", "true");
       yield* play.click(statusChoice("To do"));
       yield* play.expect(rowStatus).toHaveAttribute("aria-description", "To do");
        yield* play.click(Locator.inside(projects, button("Read a book")));
        yield* play.expect(dialog("Edit project")).toExist();
        expect(router.location().url).toBe("/");
        yield* play.click(settings);
        yield* play.expect(iconPicker).toHaveAttribute("title", "book-open");
       yield* play.expect(status).toHaveText("To do");
       yield* play.click(HtmlLocator.role("combobox", { name: "Status" }));
       yield* play.click(HtmlLocator.role("option", { name: "Done" }));
       yield* TestClock.adjust("1 second");
       const { actions } = yield* Fixture;
       expect((yield* Ref.get(actions)).at(-1)).toEqual(savedForm("project", "read-book", { status: "done" }));
       yield* play.expect(dialog("Edit project")).toExist();
       const settingsForm = HtmlLocator.role("form", { name: "Edit project form" });
       yield* play.expect(Locator.inside(settingsForm, button("Save settings"))).toExist();
       const settingsFields = { icon: "book-open", weeklyGoalMinutes: "90" };
       yield* play.fire(settingsForm, "submit", {
         fields: settingsFields,
         entries: Object.entries(settingsFields),
       });
       expect((yield* Ref.get(actions)).at(-1)).toEqual(savedForm("project", "read-book", {
         icon: "book-open", weeklyGoalMinutes: 90, goalMinutes: 0, goalType: "minimum", color: "#327b68",
        }));
        yield* play.expect(dialog("Edit project")).toExist();
        yield* play.type(HtmlLocator.label("Color"), "#123456");
        yield* play.click(Locator.inside(dialog("Edit project"), button("Expand editor")));
       expect(router.location().url).toBe("/projects/read-book");
       yield* play.expect(dialog("Edit project")).toBeAbsent();
        yield* play.expect(button("Edit project")).toBeAbsent();
        yield* play.expect(HtmlLocator.role("region", { name: "Tasks" })).toExist();
        const projectProperties = HtmlLocator.role("complementary", { name: "Properties" });
        yield* play.expect(Locator.inside(projectProperties, HtmlLocator.role("region", { name: "Tasks" }))).toBeAbsent();
        const projectActions = HtmlLocator.role("group", { name: "Project actions" });
        yield* play.expect(Locator.inside(projectActions, button("Start timer for Read a book"))).toExist();
        yield* play.expect(HtmlLocator.label("Name")).toHaveValue("Read a book");
        yield* play.type(HtmlLocator.label("Name"), "Read a novel");
        const projectNotes = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read two chapters." }] }] };
        yield* play.mounted(richTextMount, { _tag: "Changed", value: projectNotes });
        yield* TestClock.adjust("1 second");
        expect((yield* Ref.get(actions)).at(-1)).toEqual(savedForm("project", "read-book", {
          name: "Read a novel", notes: JSON.stringify(projectNotes),
        }));
        yield* play.expect(HtmlLocator.role("heading", { name: "Read a novel" })).toExist();
         yield* play.expect(Locator.inside(projectProperties, settings)).toHaveAttribute("aria-expanded", "true");
         yield* play.expect(iconPicker).toHaveAttribute("title", "book-open");
         yield* play.expect(Locator.inside(projectProperties, HtmlLocator.label("Color"))).toHaveValue("#123456");
        yield* play.expect(Locator.inside(projectProperties, status)).toHaveText("Done");
        const pageSettings = { ...settingsFields, weeklyGoalMinutes: "120" };
        yield* play.fire(settingsForm, "submit", {
          fields: pageSettings,
          entries: Object.entries(pageSettings),
        });
        expect((yield* Ref.get(actions)).at(-1)).toEqual(savedForm("project", "read-book", {
          icon: "book-open", weeklyGoalMinutes: 120, goalMinutes: 0, goalType: "minimum", color: "#327b68",
        }));
        yield* play.expect(HtmlLocator.label("Name")).toHaveValue("Read a novel");
    }),
  );
  it.effect(
    "shows project progress in the list and starts a timer from the project dialog",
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
        yield* play.click(button("Focus"));
        const editor = dialog("Edit project");
        yield* play.type(Locator.inside(editor, HtmlLocator.label("Name")), "Focus draft");
        yield* play.click(Locator.inside(editor, button("Start timer for Focus draft")));
        yield* play.expect(Locator.inside(editor, button("Stop timer for Focus draft"))).toExist();
        yield* play.expect(Locator.inside(editor, HtmlLocator.label("Name"))).toHaveValue("Focus draft");
        const { actions } = yield* Fixture;
        expect((yield* Ref.get(actions)).at(-1)).toEqual(
          Action.Start({ referenceType: "project", referenceId: "focus", confirmMaximum: false }),
        );
      }),
  );
  it.effect("starts and stops a timer from the task dialog", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      const { actions } = yield* Fixture;
      yield* router.navigate(`/day?day=${monday}`);
      yield* play.click(button("Plan the week"));
      const editor = dialog("Edit task");
      const start = Locator.inside(editor, button("Start timer for Plan the week"));
      yield* play.click(start);
      yield* play.click(Locator.inside(editor, button("Stop timer for Plan the week")));
      yield* play.expect(start).toExist();
      expect((yield* Ref.get(actions)).slice(-2)).toEqual([
        Action.Start({ referenceType: "task", referenceId: "scheduled-task", confirmMaximum: false }),
        Action.Stop({ id: "running-timer" }),
      ]);
    }),
  );
  it.effect("counts open project tasks across dates and meters completed tasks", () =>
    Effect.gen(function* () {
      const { state } = yield* Fixture;
      const task = { projectId: "focus", date: null, notes: textDocument(""), type: null };
      yield* Ref.update(state, (data) => ({
        ...data,
        tasks: [
          { ...task, id: "a", title: "Plan", status: "todo" },
          { ...task, id: "b", title: "Write", status: "in-progress", date: monday },
          { ...task, id: "c", title: "Research", status: "done" },
          { ...task, id: "d", title: "Other", status: "todo", projectId: null },
        ],
      }));
      const play = yield* playApp;
      const meter = HtmlLocator.role("progressbar", { name: "Focus task completion" });
      yield* play.expect(meter).toHaveAttribute("aria-valuetext", "1 of 3 completed, 2 open tasks");
    }),
  );
  it.effect("opens a project's task list and preselects the project for new tasks", () =>
    Effect.gen(function* () {
      const { state } = yield* Fixture;
      const task = {
        id: "outline", title: "Write outline", date: monday, notes: textDocument("Start with the introduction"),
        status: "todo" as const, type: null,
      };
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
      yield* play.expect(Locator.inside(scheduled, Locator.text("Start with the introduction"))).toExist();
      yield* play.expect(Locator.inside(scheduled, Locator.text("Focus", { exact: true }))).toBeAbsent();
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
  it.effect("keeps a task out of the inbox while it belongs to a project", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const { actions } = yield* Fixture;
      const router = yield* Router.Router;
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
      const progress = HtmlLocator.role("combobox", { name: "Status" });
      yield* play.expect(progress).toHaveText("To do");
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
      yield* play.expect(button("Draft agenda")).toBeAbsent();
      yield* play.expect(Locator.text("Your inbox is empty")).toExist();
      expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
        _tag: "Save",
        editor: { kind: "task", fields: { title: "Draft agenda", projectId: "focus" } },
      });

      yield* router.navigate("/projects/focus");
      const status = Locator.inside(
        taskList,
        taskStatusButton("Draft agenda"),
      );
      const edit = Locator.inside(taskList, button("Draft agenda"));
      const remove = Locator.inside(
        taskList,
        button("Delete task: Draft agenda"),
      );
      yield* play.expect(status).toHaveAttribute("aria-description", "To do");
      yield* play.expect(remove).toBeAbsent();
      yield* play.click(edit);
      yield* play.expect(dialog("Edit task")).toExist();
      yield* play.expect(projectSelect).toHaveText(/Focus/);
      yield* play.click(button("Close"));
      yield* play.click(status);
      yield* play.click(statusChoice("Done"));
      yield* play.expect(status).toHaveAttribute("aria-description", "Done");
      yield* play.expect(dialog("Edit task")).toBeAbsent();
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.UpdateTask({ id: "task", payload: { status: "done" } }),
      );
      yield* play.click(edit);
      const taskProgress = Locator.inside(dialog("Edit task"), progress);
      yield* play.expect(taskProgress).toHaveText("Done");
      yield* play.click(taskProgress);
      yield* play.click(HtmlLocator.role("option", { name: "To do" }));
      yield* play.expect(taskProgress).toHaveText("To do");
      yield* play.click(projectSelect);
      yield* play.click(HtmlLocator.role("option", { name: "No project" }));
      yield* play.expect(projectSelect).toHaveText(/No project/);
      const task = dialog("Edit task");
       yield* play.expect(Locator.inside(task, button("Save"))).toBeAbsent();
      const taskNotes = { type: "doc", content: [
            { type: "paragraph", content: [
              { type: "text", marks: [{ type: "bold" }], text: "Prepare" },
              { type: "text", text: " the agenda." },
            ] },
            { type: "taskList", content: [
              { type: "taskItem", attrs: { checked: false }, content: [
                { type: "paragraph", content: [{ type: "text", text: "Invite the team" }] },
              ] },
            ] },
          ] };
      const notes = JSON.stringify(taskNotes);
      yield* play.mounted(Locator.inside(task, richTextSurface), richTextMount, {
        _tag: "Changed", value: taskNotes,
      });
        yield* play.expect(Locator.inside(task, HtmlLocator.role("status"))).toHaveText("Changes pending…");
       yield* play.click(Locator.inside(task, button("Close")));
      yield* TestClock.adjust("1 second");
      yield* play.expect(edit).toBeAbsent();
      yield* router.navigate("/");
      yield* play.expect(edit).toExist();
      yield* play.click(edit);
      yield* play.expect(progress).toHaveText("To do");
       yield* play.expect(Locator.inside(dialog("Edit task"), storedField("notes"))).toHaveValue(notes);
      yield* play.expect(Locator.inside(dialog("Edit task"), button("Delete task"))).toExist();
      yield* play.type(Locator.inside(dialog("Edit task"), HtmlLocator.label("Title")), "Agenda draft");
      yield* play.click(Locator.inside(dialog("Edit task"), button("Expand editor")));
      expect(router.location().url).toBe("/tasks/task/edit");
      yield* play.expect(dialog("Edit task")).toBeAbsent();
      const taskPage = HtmlLocator.role("form", { name: "Edit task form" });
      const properties = HtmlLocator.role("complementary", { name: "Properties" });
       yield* play.expect(Locator.inside(breadcrumb, HtmlLocator.role("link", { name: "Tasks" })))
         .toHaveAttribute("href", "/tasks");
      yield* play.expect(Locator.inside(properties, progress)).toHaveText("To do");
      yield* play.expect(Locator.inside(properties, projectSelect)).toHaveText(/No project/);
       yield* play.expect(Locator.inside(taskPage, storedField("notes"))).toHaveValue(notes);
      const pageTitle = Locator.inside(taskPage, HtmlLocator.label("Title"));
       yield* play.expect(pageTitle).toHaveValue("Agenda draft");
       yield* play.type(pageTitle, "Updated agenda");
        const saveStatus = Locator.inside(taskPage, HtmlLocator.role("status"));
        yield* TestClock.adjust("499 millis");
        yield* play.expect(saveStatus).toHaveText("Changes pending…");
       yield* TestClock.adjust("200 millis");
       yield* play.expect(saveStatus).toHaveText("Saving changes…");
       yield* TestClock.adjust("1 millis");
       yield* play.expect(saveStatus).toHaveText("Last save successful");
      expect((yield* Ref.get(actions)).at(-1)).toEqual(
        Action.UpdateTask({ id: "task", payload: { title: "Updated agenda" } }),
      );
      const editorDelete = Locator.inside(taskPage, button("Delete task"));
      yield* play.click(editorDelete);
      const confirmation = HtmlLocator.role("alertdialog", {
        name: "Delete this item?",
      });
      yield* play.expect(confirmation).toExist();
      yield* play.expect(Locator.and(confirmation, Locator.attr("data-nested"))).toBeAbsent();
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
      expect(router.location().url).toBe("/");
      yield* play.expect(button("Updated agenda")).toBeAbsent();
    }),
  );

  it.effect("marks the active navigation link and restores it on Back", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const router = yield* Router.Router;
      yield* play
         .expect(activeSidebarLink)
        .toHaveText("Dashboard");
      yield* router.navigate("/calendar?month=2026-08");
      yield* play
        .expect(HtmlLocator.role("region", { name: "Month calendar" }))
        .toExist();
      yield* play
         .expect(activeSidebarLink)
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
         .expect(activeSidebarLink)
        .toHaveText("Dashboard");
    }),
  );

  it.effect("updates the selected theme from the sidebar", () =>
    Effect.gen(function* () {
      const play = yield* playApp;
      const system = HtmlLocator.role("menuitemradio", { name: "System" });
      const dark = HtmlLocator.role("menuitemradio", { name: "Dark" });
      const switchTheme = Locator.inside(Locator.tag("aside"), button("Switch theme"));
      yield* play.expect(Locator.inside(Locator.tag("header"), button("Switch theme"))).toBeAbsent();
      yield* play.click(switchTheme);
      yield* play.expect(system).toHaveAttribute("aria-checked", "true");
      yield* play.click(dark);
      yield* play.expect(dark).toBeAbsent();
      yield* play.click(switchTheme);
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
        yield* play.mounted(TrackRecordDrag, {
          _tag: "Dropped",
          id: recordKey("workout", "first-run"),
          from: { list: monday, index: 1 },
          to: { list: tuesday, index: 0 },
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
        yield* play.mounted(TrackRecordDrag, scheduledTaskDrag("2026-08-25"));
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
          .expect(option("New project"))
          .toBeAbsent();
        yield* play.click(option("New task"));
        yield* play
          .expect(
            Locator.inside(dialog("Add task"), HtmlLocator.label("Scheduled date")),
          )
          .toHaveValue("2026-08-25");
        yield* play.click(button("Close"));
        yield* play.click(create);
        yield* play.click(option("New workout"));
        const workout = dialog("Add workout");
        const startDate = Locator.inside(workout, HtmlLocator.label("Start date"));
        const startTime = Locator.inside(workout, HtmlLocator.label("Start time"));
        yield* play.expect(startDate).toHaveValue("2026-08-25");
        yield* play.expect(startTime).toHaveValue("08:00");
        yield* play.type(startTime, "08:30");
        yield* play.click(Locator.inside(workout, button("Save")));
        yield* play.expect(workout).toBeAbsent();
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
          yield* play.click(create);
          yield* play.click(option("New task"));
          yield* play.expect(dialog("Add task")).toExist();
          yield* play
            .expect(HtmlLocator.label("Scheduled date"))
            .toHaveValue("2026-08-01");
          yield* play.click(button("Close"));
          yield* play.click(create);
          yield* play.click(option("New time block"));
          yield* play.expect(dialog("Add time block")).toExist();
          yield* play.expect(HtmlLocator.label("Start date")).toHaveValue("2026-08-01");
          yield* play.expect(HtmlLocator.label("Start time")).toHaveValue("09:00");
        }),
    );
  },
);

it.layer(TestApp("/day"), { buildPerTest: true })(
  "Day view",
  (it) => {
    it.effect("highlights the planner's current day in task and habit date pickers", () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-12-19T02:00:00Z"));
        const play = yield* playApp;
        for (const name of ["Add task", "Add habit"]) {
          yield* play.click(button(name));
          yield* play.click(Locator.inside(dialog(name), button("Open calendar")));
          yield* play.expect(button(/December 18, 2026/)).toHaveAttribute("aria-current", "date");
          yield* play.click(Locator.inside(dialog(name), button("Close")));
        }
      }),
    );

    it.effect("opens on today and lets you browse the adjacent days", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const router = yield* Router.Router;
        const sunday = adjacentDay(monday, -1);
        const previous = HtmlLocator.role("link", { name: "Previous day" });
        const next = HtmlLocator.role("link", { name: "Next day" });
        yield* play
           .expect(activeSidebarLink)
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
        for (const name of ["Add habit", "Add workout"]) {
          yield* play.click(button(name));
          yield* play
            .expect(Locator.inside(dialog(name), HtmlLocator.label("Start date")))
            .toHaveValue(monday);
          if (name === "Add workout")
            yield* play.expect(Locator.inside(dialog(name), HtmlLocator.label("Start time"))).toHaveValue("08:00");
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
                 taskStatusButton("Plan the week"),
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
    it.effect("prefills the date from the selected weekday's palette", () =>
      Effect.gen(function* () {
        const play = yield* playDay;
        const createTuesday = button("Create for Tuesday, August 18, 2026");
        const createWednesday = button("Create for Wednesday, August 19, 2026");
        yield* play.click(createTuesday);
        yield* play.expect(Locator.inside(palette, HtmlLocator.role("group", { name: "Create for Tuesday, August 18, 2026" }))).toExist();
        yield* play.click(option("New habit"));
        yield* play
          .expect(
            Locator.inside(dialog("Add habit"), HtmlLocator.label("Start date")),
          )
          .toHaveValue(tuesday);
        yield* play.click(button("Close"));
        yield* play.click(createWednesday);
        yield* play.click(option("New time block"));
        yield* play
          .expect(
            Locator.inside(dialog("Add time block"), HtmlLocator.label("Start date")),
          )
          .toHaveValue(wednesday);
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
             Locator.inside(taskZone(monday), Locator.attr(Sortable.item, recordKey("task", "scheduled-task"))),
          )
          .toExist();
        yield* play
          .expect(Locator.and(button("Plan the week"), Locator.attr(Sortable.handle, "")))
          .toExist();
        yield* play.mounted(TrackRecordDrag, scheduledTaskDrag(monday));
        expect(yield* Ref.get(actions)).toEqual([]);
        yield* play.mounted(TrackRecordDrag, scheduledTaskDrag(tuesday));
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
          yield* play.expect(HtmlLocator.label("Start date")).toHaveValue(monday);
          yield* play.expect(HtmlLocator.label("Start time")).toHaveValue("09:00");
          yield* play.expect(HtmlLocator.label("End date")).toHaveValue(monday);
          yield* play.expect(HtmlLocator.label("End time")).toHaveValue("10:00");
          yield* play.type(HtmlLocator.label("Start time"), "09:15");
          yield* play.type(HtmlLocator.label("End date"), tuesday);
          yield* play.click(button("Save"));
          const { actions } = yield* Fixture;
          expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
            _tag: "Save",
            editor: {
              kind: "block",
              fields: {
                startTime: dateTime(monday, "09:15"),
                endTime: dateTime(tuesday, "10:00"),
              },
            },
          });
        }),
    );

    it.effect("clears both end fields to leave a time block running", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        yield* play.click(button(/^Edit Writing session:/));
        yield* play.click(button("Clear end"));
        yield* play.expect(HtmlLocator.label("End date")).toHaveValue("");
        yield* play.expect(HtmlLocator.label("End time")).toHaveValue("");
        yield* play.click(button("Save"));
        expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
          _tag: "Save",
          editor: {
            kind: "block",
            id: "block",
            fields: { startTime: dateTime(monday, "10:00"), endTime: "" },
          },
        });
      }),
    );

    it.effect("assigns an existing time block to a task", () =>
      Effect.gen(function* () {
        const play = yield* playApp;
        const { actions } = yield* Fixture;
        yield* play.click(button(/^Edit Writing session:/));
        const reference = HtmlLocator.role("combobox", { name: "Task or project" });
        yield* play.expect(reference).toHaveText("Focus");
        yield* play.click(reference);
        yield* play.type(HtmlLocator.role("combobox", { name: "Search tasks and projects" }), "Plan the week");
        yield* play.expect(HtmlLocator.role("option", { name: "Focus, project" })).toBeAbsent();
        yield* play.click(HtmlLocator.role("option", { name: "Plan the week, task" }));
        yield* play.expect(reference).toHaveText("Plan the week");
        yield* play.click(button("Save"));
        expect((yield* Ref.get(actions)).at(-1)).toMatchObject({
          _tag: "Save",
          editor: { kind: "block", id: "block", fields: { referenceType: "task", referenceId: "scheduled-task" } },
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
