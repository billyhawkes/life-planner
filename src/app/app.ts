import { Command, Router, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { AlertDialog } from "effect/ui/kit";
import { Clock, Effect, Schema, Stream } from "effect";
import { Loading } from "@krak-stack/registry/loading/html";
import { Download, FolderOpen, Inbox } from "@krak-stack/registry/lucide-effect";
import {
  SidebarLayout,
  SidebarPageHeader,
} from "@krak-stack/registry/sidebar-layout/html";
import { ThemeSwitcher } from "@krak-stack/registry/theme-switcher/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import {
  AlertDialogBackdrop,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogViewport,
} from "@/components/effectcn/alert-dialog";
import { DialogCloseIcon } from "@/components/effectcn/dialog";
import {
  Button,
  buttonVariants,
} from "@/components/effectcn/button";
import { editorForm, modal, names } from "@/components/editor";
import { RecordIcon } from "@/components/record-icon";
import { panel } from "@/components/panel";
import { CreateMenu, headerCreateMenuKey, recordListSkeleton } from "@/components/records";
import { formatCalendarDay, instantMillis, plannerDate } from "@/lib/planner-date";
import { blockFormInstants, CancelTimer, CreateBlock, CreateProject, DeleteBlock, DeleteProject, RetryTimeline, StartTimer, StopTimer, TimelineQuery, UpdateBlock, UpdateProject } from "@/services/timeline/client";
import { decodeBlockForm, decodeProjectForm, TimelineError } from "@/services/timeline/schema";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { CreateTask, DeleteTask, RetryTasks, TaskQuery, UpdateTask } from "@/services/tasks/client";
import { decodeTaskForm } from "@/services/tasks/schema";
import { CompleteHabit, CreateHabit, DeleteHabit, HabitQuery, RetryHabits, UpdateHabit } from "@/services/habits/client";
import { decodeHabitForm } from "@/services/habits/schema";
import { CreateWorkout, DeleteWorkout, RefreshWorkouts, UpdateWorkout, WorkoutQuery, WorkoutStatsQuery } from "@/services/workouts/client";
import { decodeWorkoutForm } from "@/services/workouts/schema";
import {
  adjacentMonth,
  dayLinks,
  monthLinks,
  PlannerRoute,
  weekLinks,
} from "@/router";
import { CalendarView } from "@/routes/calendar/view";
import { BudgetCreateKind, BudgetCreateRequest, BudgetImportView } from "@/routes/budgets/import-view";
import { DashboardView } from "@/routes/dashboard/view";
import { DayView } from "@/routes/day/view";
import { ProjectView } from "@/routes/projects/view";
import { StatsSearch } from "@/routes/workouts/route";
import { StatsView } from "@/routes/workouts/view";
import { AssetsView, AssetUploadDialog } from "@/services/assets/client";
import { WorkoutsImport } from "@/services/workouts/client/import-form";
import { WeekView } from "@/routes/week/view";
import { habitScheduleFor, timelineScope, workoutScheduleFor, workoutStatsFor, type PlannerData } from "./view-data";
import { Action, DeleteTarget, Editor, backgroundRecordKey, deleteTargetFor, recordKey } from "./editor-state";
import { ApplyTheme, PlannerTheme } from "./theme";
import { labels, sidebarBrand, sidebarGroups } from "./sidebar";

const Message = UiSchema.TaggedEnum({
  RequestedRetry: { source: Schema.Literals(["timeline", "habits", "workouts"]) },
  RequestedTaskRetry: {},
  Routed: { route: PlannerRoute },
  ChangedStatsFilter: {
    search: StatsSearch,
  },
  Edit: { editor: Editor },
  CreateBudget: { kind: BudgetCreateKind },
  CloseAssetUpload: {},
  ToggleWorkoutImport: { open: Schema.Boolean },
  WorkoutImportBusy: { busy: Schema.Boolean },
  ChangedEditorField: { name: Schema.String, value: Schema.String },
  ToggledProjectSettings: { open: Schema.Boolean },
  CloseEditor: {},
  EditorExited: {},
  CloseConfirmation: {},
  ConfirmationExited: {},
  Acted: { action: Action },
  RecordSettled: { key: Schema.String, error: Schema.optional(Schema.String) },
  Confirmed: {},
  DeleteRequested: { target: DeleteTarget },
  TimerCancelRequested: { id: Schema.String },
  TimerLimitReached: { labelId: Schema.String, message: Schema.String },
  Saved: { notice: Schema.String },
  BudgetImported: { notice: Schema.String },
  SaveFailed: { message: Schema.String },
  Tick: { now: Schema.Number },
  ChangedTheme: { theme: PlannerTheme },
  RequestedOpenPlannerMenu: { key: Schema.String },
  RequestedClosePlannerMenu: { key: Schema.String },
});

const TimerPrompt = UiSchema.TaggedEnum({
  Discard: { id: Schema.String },
  Limit: { labelId: Schema.String, message: Schema.String },
});

const descriptions = {
  dashboard: "Manage your inbox and projects.",
  project: "View and manage tasks linked to this project.",
  day: "See what’s planned and track how you spend your day.",
  week: "Plan workouts, tasks, and habits across the week.",
  calendar: "Browse your plans and activity by date.",
  workouts: "See how your training is trending and import workout records.",
};
const dayTitle = (day: string) =>
  formatCalendarDay(day, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
const relativePeriodLabel = (
  date: string,
  current: string,
  step: number,
  labels: { previous: string; current: string; next: string },
  shift = adjacentDay,
) => {
  if (date === current) return labels.current;
  if (date === shift(current, -step)) return labels.previous;
  if (date === shift(current, step)) return labels.next;
};
const weekTitle = (day: string) => {
  const dates = weekDays(day);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).formatRange(
    instantMillis(dates[0]!),
    instantMillis(dates[6]!),
  );
};
const monthTitle = (month: string) =>
  formatCalendarDay(`${month}-01`, {
    month: "long",
    year: "numeric",
  });
const periodNavigation = <Msg>(
  h: Html.H<Msg>,
  unit: "day" | "week" | "month",
  links: { earlier: string; later: string },
) =>
  h.nav
    .attr(
      "aria-label",
      {
        day: "Day navigation",
        week: "Week navigation",
        month: "Month navigation",
      }[unit],
    )
    .class("flex shrink-0 items-center gap-2")
    .children(
      (["previous", "next"] as const).map((direction) => {
        const previous = direction === "previous";
        return h.a
          .key(direction)
          .class(
            buttonVariants({
              variant: "outline",
              size: "icon",
              class: "size-11",
            }),
          )
          .attrs({
            href: previous ? links.earlier : links.later,
            "aria-label": `${previous ? "Previous" : "Next"} ${unit}`,
          })
          .children(RecordIcon(h, direction));
      }),
    );
const mutate = (action: Action, route: PlannerRoute, today: string, key?: string) => {
  const succeeded = (notice: string) => key
    ? Message.RecordSettled({ key })
    : Message.Saved({ notice });
  const failed = (message: string) => key
    ? Message.RecordSettled({ key, error: message })
    : Message.SaveFailed({ message });
  const result = Command.match({
    onSuccess: () => succeeded(""),
    onFailure: (error: unknown) => error instanceof TimelineError
      ? action._tag === "Start" && !action.confirmMaximum && error.maximumReached
        ? Message.TimerLimitReached({ labelId: action.labelId, message: error.message })
        : failed(error.message)
      : failed("The change could not be saved. Please try again."),
  });
  const save = <A, E, C>(decoded: Effect.Effect<A, E>, issue: (payload: A) => C) => {
    const payload = Effect.runSync(Effect.option(decoded));
    return payload._tag === "Some" ? issue(payload.value) : undefined;
  };
  switch (action._tag) {
    case "Save": {
      const { kind, id, fields } = action.editor;
      switch (kind) {
        case "task": return save(decodeTaskForm(fields), (payload) => id
          ? UpdateTask.make({ params: { id }, payload }).pipe(result)
          : CreateTask.make({ payload }).pipe(result));
        case "habit": return save(decodeHabitForm(fields), (payload) => id
          ? UpdateHabit.make({ params: { id }, payload }).pipe(result)
          : CreateHabit.make({ payload }).pipe(result));
        case "workout": return save(decodeWorkoutForm(fields), (payload) => id
          ? UpdateWorkout.make({ id, payload: {
              ...payload, distanceKilometres: payload.distanceKilometres ?? null, notes: payload.notes ?? null,
            } }).pipe(result)
          : CreateWorkout.make({ payload }).pipe(result));
        case "project": return save(decodeProjectForm(fields), (payload) => id
          ? UpdateProject.make({ params: { id }, payload }).pipe(result)
          : CreateProject.make({ payload }).pipe(result));
        case "block": return save(decodeBlockForm(fields), (payload) => id
          ? UpdateBlock.make({ id, payload }).pipe(result)
          : CreateBlock.make({ payload }).pipe(result));
      }
    }
    case "Delete": {
      const args = { params: { id: action.id } };
      switch (action.kind) {
        case "task": return DeleteTask.make(args).pipe(result);
        case "habit": return DeleteHabit.make(args).pipe(result);
        case "workout": return DeleteWorkout.make(args).pipe(result);
        case "project": return DeleteProject.make(args).pipe(result);
        case "block": return DeleteBlock.make(args).pipe(result);
      }
    }
    case "UpdateTask": return UpdateTask.make({ params: { id: action.id }, payload: action.payload }).pipe(result);
    case "CompleteHabit": return CompleteHabit.make({
      id: action.id, date: action.date, completed: action.completed, schedule: habitScheduleFor(route, today),
    }).pipe(result);
    case "UpdateWorkout": return UpdateWorkout.make({
      id: action.id, payload: action.payload, schedule: workoutScheduleFor(route, today), moveTo: action.moveTo,
    }).pipe(result);
    case "AdjustBlock": return UpdateBlock.make({
      id: action.id, payload: action.payload, scope: timelineScope(route),
    }).pipe(result);
    case "Start": return StartTimer.make({ payload: { labelId: action.labelId, confirmMaximum: action.confirmMaximum } }).pipe(result);
    case "Stop": return StopTimer.make({ params: { id: action.id } }).pipe(result);
    case "CancelTimer": return CancelTimer.make({ params: { id: action.id } }).pipe(result);
  }
};

export const App = Html.component({
  name: "LifePlanner",
  restore: false,
  props: Schema.Struct({
    route: PlannerRoute,
    theme: Schema.optional(PlannerTheme),
    now: Schema.Number,
    timeZone: Schema.String,
  }),
  model: Schema.Struct({
    route: PlannerRoute,
    editor: Schema.NullOr(Editor),
    editorClosing: Schema.Boolean,
    workoutImport: Schema.Boolean,
    workoutImportBusy: Schema.Boolean,
    budgetCreate: Schema.NullOr(BudgetCreateRequest),
    deleteTarget: Schema.NullOr(DeleteTarget),
    timerPrompt: Schema.NullOr(TimerPrompt),
    confirmationClosing: Schema.Boolean,
    busy: Schema.Boolean,
    pendingRecords: Schema.Array(Schema.String),
    recordError: Schema.String,
    error: Schema.String,
    notice: Schema.String,
    now: Schema.Number,
    timeZone: Schema.String,
    openMenu: Schema.NullOr(Schema.String),
    projectSettingsOpen: Schema.Boolean,
    theme: PlannerTheme,
  }).annotate({ identifier: "LifePlannerModel" }),
  message: Message,
  queries: {
    tasks: {
      query: TaskQuery,
      restore: false,
      args: ({ model }) => ["workouts", "budgets", "budgetImport", "assets"].includes(model.route._tag) ? undefined : {},
    },
    timeline: {
      query: TimelineQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => ({ scope: timelineScope(model.route) }),
    },
    habits: {
      query: HabitQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => habitScheduleFor(model.route, plannerDate(model.now, model.timeZone)),
    },
    workouts: {
      query: WorkoutQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => workoutScheduleFor(model.route, plannerDate(model.now, model.timeZone)),
    },
    stats: {
      query: WorkoutStatsQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => workoutStatsFor(model.route, plannerDate(model.now, model.timeZone)),
    },
  },
}).make({
  init: ({ props }) => ({
    route: props.route,
    editor: null,
    editorClosing: false,
    workoutImport: false,
    workoutImportBusy: false,
    budgetCreate: null,
    deleteTarget: null,
    timerPrompt: null,
    confirmationClosing: false,
    busy: false,
    pendingRecords: [],
    recordError: "",
    error: "",
    notice: "",
    now: props.now,
    timeZone: props.timeZone,
    openMenu: null,
    projectSettingsOpen: false,
    theme: props.theme ?? "system",
  }),
  subscriptions: ({ model }) => [
    Router.subscription(PlannerRoute, model.route, (route) =>
      Message.Routed({ route }),
    ),
    HtmlSubscription.shortcuts(model.busy ? [] : [{
      key: "k",
      mod: true,
      shift: false,
      message: Message.RequestedOpenPlannerMenu({ key: headerCreateMenuKey }),
    }]),
    Subscription.make(
      "Timer",
      Stream.tick("1 second").pipe(
        Stream.mapEffect(() => Clock.currentTimeMillis),
        Stream.map((now) => Message.Tick({ now })),
      ),
    ),
  ],
  update: {
    RequestedTaskRetry: ($) => $.run(RetryTasks.make({})),
    RequestedRetry: ($, { source }) => {
      if (source === "timeline") return $.run(RetryTimeline.make({ scope: timelineScope($.model.route) }));
      if (source === "workouts") return $.run(RefreshWorkouts.make({}));
      const args = habitScheduleFor($.model.route, plannerDate($.model.now, $.model.timeZone));
      return args ? $.run(RetryHabits.make(args)) : $.model;
    },
    Routed: ($, { route }) =>
      $.evolve({
        route,
        editorClosing: $.model.editor !== null,
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        recordError: "",
        openMenu: null,
      }),
    ChangedStatsFilter: ($, { search }) =>
      $.model.route._tag === "workouts"
        ? $.run(
            Router.patchSearch(PlannerRoute, $.model.route, search, {
              history: "push",
            }).pipe(Command.asNoop),
          )
        : $.model,
    Edit: ($, { editor }) =>
      $.model.busy || (editor.id !== null && $.model.pendingRecords.includes(recordKey(editor.kind, editor.id)))
        ? $.model
        : $.evolve({
            editor,
            editorClosing: false,
            workoutImport: false,
            workoutImportBusy: false,
            projectSettingsOpen: false,
            openMenu: null,
            error: "",
            notice: "",
          }),
    CreateBudget: ($, { kind }) => $.evolve({
      openMenu: null,
      budgetCreate: { kind, sequence: ($.model.budgetCreate?.sequence ?? 0) + 1 },
    }),
    CloseAssetUpload: ($) => $.model.route._tag === "assets"
      ? $.run(Router.replace(PlannerRoute, PlannerRoute.assets()).pipe(Command.asNoop))
      : $.model,
    BudgetImported: ($, { notice }) => {
      const { route } = $.model;
      const next = $.evolve({ notice });
      if (route._tag !== "budgetImport") return next;
      const { month } = route.search;
      return next.run(Router.replace(PlannerRoute, PlannerRoute.budgets({
        search: { tab: "log", ...(month === undefined ? {} : { month }) },
      })).pipe(Command.asNoop));
    },
    ToggleWorkoutImport: ($, { open }) =>
      $.model.workoutImportBusy ? $.model : $.evolve({ workoutImport: open }),
    WorkoutImportBusy: ($, { busy }) => $.evolve({ workoutImportBusy: busy }),
    ToggledProjectSettings: ($, { open }) => $.evolve({ projectSettingsOpen: open }),
    ChangedEditorField: ($, { name, value }) =>
      $.model.editor && !$.model.editorClosing && !$.model.busy
        ? $.evolve({
            editor: {
              ...$.model.editor,
              fields: { ...$.model.editor.fields, [name]: value },
            },
          })
        : $.model,
    CloseEditor: ($) =>
      $.model.busy || $.model.workoutImportBusy || !$.model.editor || $.model.editorClosing
        ? $.model
        : $.evolve({ editorClosing: true, openMenu: null, error: "" }),
    // Closing only changes `open`; keep the dialog's payload until it exits.
    EditorExited: ($) =>
      $.model.editorClosing
        ? $.evolve({ editor: null, editorClosing: false, workoutImport: false, workoutImportBusy: false })
        : $.model,
    CloseConfirmation: ($) =>
      $.model.busy || $.model.confirmationClosing
        ? $.model
        : $.evolve({ confirmationClosing: true, openMenu: null, error: "" }),
    ConfirmationExited: ($) =>
      $.model.confirmationClosing
        ? $.evolve({
            deleteTarget: null,
            timerPrompt: null,
            confirmationClosing: false,
          })
        : $.model,
    Acted: ($, { action }) => {
      if ($.model.busy) return $.model;
      if (action._tag === "Save" && action.editor.id !== null &&
        $.model.pendingRecords.includes(recordKey(action.editor.kind, action.editor.id)))
        return $.model;
      const { route, now, timeZone } = $.model;
      const today = plannerDate(now, timeZone);
      const key = backgroundRecordKey(action);
      if (key && $.model.pendingRecords.includes(key)) return $.model;
      const command = mutate(action, route, today, key);
      if (!command) return $.evolve({
        openMenu: null,
        notice: "",
        error: "Check the entered values and try again.",
      });
      if (key) {
        return $.evolve({
          pendingRecords: [...$.model.pendingRecords, key],
          recordError: "",
        }).run(command);
      }
      return $.evolve({
        busy: true,
        openMenu: null,
        error: "",
        notice: "",
      }).run(command);
    },
    RecordSettled: ($, { key, error }) =>
      $.evolve({
        pendingRecords: $.model.pendingRecords.filter(
          (pending) => pending !== key,
        ),
        ...(error ? { recordError: error } : {}),
      }),
    DeleteRequested: ($, { target }) =>
      $.model.busy || $.model.pendingRecords.includes(recordKey(target.kind, target.id))
        ? $.model
        : $.evolve({
            deleteTarget: target,
            timerPrompt: null,
            confirmationClosing: false,
            openMenu: null,
            error: "",
          }),
    TimerCancelRequested: ($, { id }) =>
      $.model.busy
        ? $.model
        : $.evolve({
            deleteTarget: null,
            timerPrompt: TimerPrompt.Discard({ id }),
            confirmationClosing: false,
            openMenu: null,
            error: "",
          }),
    TimerLimitReached: ($, { labelId, message }) =>
      $.evolve({
        busy: false,
        deleteTarget: null,
        timerPrompt: TimerPrompt.Limit({ labelId, message }),
        confirmationClosing: false,
      }),
    Confirmed: ($) => {
      const { deleteTarget, timerPrompt } = $.model;
      const target =
        timerPrompt?._tag === "Discard"
          ? Action.CancelTimer({ id: timerPrompt.id })
          : timerPrompt?._tag === "Limit"
            ? Action.Start({
                labelId: timerPrompt.labelId,
                confirmMaximum: true,
              })
            : deleteTarget && Action.Delete(deleteTarget);
      if ($.model.busy || $.model.confirmationClosing || !target ||
        (target._tag === "Delete" && $.model.pendingRecords.includes(recordKey(target.kind, target.id))))
        return $.model;
      const command = mutate(target, $.model.route, plannerDate($.model.now, $.model.timeZone));
      return command ? $.evolve({ busy: true, error: "" }).run(command) : $.model;
    },
    Saved: ($, { notice }) =>
      $.evolve({
        busy: false,
        workoutImportBusy: false,
        editorClosing: $.model.editor !== null,
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        notice,
      }),
    SaveFailed: ($, { message }) =>
      $.evolve({
        busy: false,
        error: message,
      }),
    Tick: ($, { now }) => $.evolve({ now }),
    ChangedTheme: ($, { theme }) => $.evolve({ theme }),
    RequestedOpenPlannerMenu: ($, { key }) => $.evolve({ openMenu: key }),
    RequestedClosePlannerMenu: ($, { key }) =>
      $.model.openMenu === key ? $.evolve({ openMenu: null }) : $.model,
  },
  view: (h, model) => {
    const { editor } = model;
    const deletableEditor = editor && deleteTargetFor(editor);
    const view = model.route._tag;
    const today = plannerDate(model.now, model.timeZone);
    const schedule = workoutScheduleFor(model.route, today);
    const day = schedule?.day ?? today;
    const month = schedule?.month ?? today.slice(0, 7);
    const { timeline, tasks: taskResult, habits, workouts, stats } = h.queries;
    const search = (model.route._tag === "dashboard" ? model.route.search.search ?? "" : schedule?.search ?? "")
      .trim().toLowerCase();
    const tasks = taskResult._tag === "Success"
      ? taskResult.value.filter((task) => `${task.title} ${task.notes}`.toLowerCase().includes(search))
      : [];
    const occurrences = habits._tag === "Success"
      ? habits.value.filter(({ habit, completed }) =>
          `${habit.name} ${habit.notes} ${completed ? "completed" : "planned"}`.toLowerCase().includes(search),
        )
      : [];
    const data: PlannerData = {
      projects: timeline._tag === "Success" ? timeline.value.projects : [],
      blocks: timeline._tag === "Success" ? timeline.value.blocks : [],
      overview: stats._tag === "Success" ? stats.value : null,
      tasks,
      days: workouts._tag === "Success" ? workouts.value.map((entry) => ({
        ...entry,
        tasks: tasks.filter((task) => task.date === entry.date),
        habits: occurrences.filter((habit) => habit.date === entry.date),
      })) : [],
    };
    const budgetPage = view === "budgets" || view === "budgetImport";
    const tasksRequired = view !== "workouts" && view !== "assets" && !budgetPage;
    const ready = view === "workouts"
      ? stats._tag === "Success"
      : timeline._tag === "Success" && (!tasksRequired || taskResult._tag === "Success")
        && (!schedule || (habits._tag === "Success" && workouts._tag === "Success"));
    const timelineError = timeline._tag === "Failure"
      ? { message: "Could not load the timeline.", retry: Message.RequestedRetry({ source: "timeline" }) }
      : undefined;
    const taskError = taskResult._tag === "Failure"
      ? { message: "Could not load tasks.", retry: Message.RequestedTaskRetry() }
      : undefined;
    const workoutError = { message: "Could not load workouts.", retry: Message.RequestedRetry({ source: "workouts" }) };
    const loadError = view === "workouts"
      ? (stats._tag === "Failure" ? workoutError : undefined)
      : timelineError ?? (taskError && tasksRequired ? taskError
        : schedule && habits._tag === "Failure"
          ? { message: "Could not load habits.", retry: Message.RequestedRetry({ source: "habits" }) }
          : schedule && workouts._tag === "Failure" ? workoutError : undefined);
    const loading = (key: string, label: string, error?: typeof loadError) =>
      error
        ? h.div.class("flex flex-wrap items-center gap-[0.65rem]").children(
            h.p.attr("role", "alert").children(error.message),
            Button(h, { onPress: error.retry }).children("Try again"),
          )
        : Loading(h, { key, props: { variant: "inline", label } });
    const projectId = model.route._tag === "project" ? model.route.params.id : undefined;
    const project = data.projects.find(({ id }) => id === projectId);
    const opts = {
      data,
      timeZone: model.timeZone,
      busy: model.busy,
      edit: (editor: Editor) => Message.Edit({ editor }),
      remove: (target: DeleteTarget) => Message.DeleteRequested({ target }),
      act: (action: Action) => Message.Acted({ action }),
      pendingRecords: model.pendingRecords,
      openMenu: model.openMenu,
      menuOpened: (key: string) => Message.RequestedOpenPlannerMenu({ key }),
      menuClosed: (key: string) => Message.RequestedClosePlannerMenu({ key }),
    };
    const patch = (search: typeof StatsSearch.Type) =>
      Message.ChangedStatsFilter({ search });
    const session = data.blocks.find((block) => block.endTime === null);
    const trackingLabel =
      data.projects.find((project) => project.id === session?.labelId)?.name ??
      "Time tracking";
    const elapsed = session
      ? Math.max(
          0,
          Math.floor((model.now - instantMillis(session.startTime)) / 1000),
        )
      : 0;
    const timerPrompt = model.timerPrompt;
    const confirming = model.deleteTarget !== null || timerPrompt !== null;
    const weekDay = schedule?.week ?? today;
    const weekSelectedDay =
      model.route._tag === "week" ? (model.route.search.week ?? today) : today;
    const period =
      model.route._tag === "week"
        ? {
             title: weekTitle(weekDay),
             badge: relativePeriodLabel(weekDay, weekDays(today)[0] ?? today, 7, {
               previous: "Last Week",
               current: "This Week",
               next: "Next Week",
             }),
            navigation: periodNavigation(h, "week", weekLinks(weekDay)),
          }
        : model.route._tag === "day"
          ? {
              title: dayTitle(day),
              badge: relativePeriodLabel(day, today, 1, {
                previous: "Yesterday",
                current: "Today",
                next: "Tomorrow",
              }),
              navigation: periodNavigation(
                h,
                "day",
                dayLinks(day, model.route.search),
              ),
            }
          : model.route._tag === "calendar"
            ? {
                   title: monthTitle(month),
                 badge: relativePeriodLabel(
                     month,
                   today.slice(0, 7),
                   1,
                   {
                     previous: "Last Month",
                     current: "This Month",
                     next: "Next Month",
                   },
                   adjacentMonth,
                 ),
                navigation: periodNavigation(
                  h,
                  "month",
                     monthLinks(month, model.route.search),
                ),
              }
            : undefined;
    const createDay =
      view === "week"
        ? weekSelectedDay
        : view === "calendar" && !today.startsWith(month)
           ? `${month}-01`
          : day;
    const page = () =>
      PlannerRoute.match(model.route, {
        dashboard: () => DashboardView(h, day, model.now, opts, {
          inbox: taskResult._tag === "Success" ? undefined : panel(
            h, "Inbox", taskError
              ? loading("inbox", "Loading tasks…", taskError)
              : recordListSkeleton(h, { label: "Loading tasks…", variant: "task" }),
            { icon: Inbox },
          ),
          projects: timeline._tag === "Success" ? undefined : panel(
            h, "Projects", timelineError
              ? loading("projects", "Loading projects…", timelineError)
              : recordListSkeleton(h, { label: "Loading projects…", variant: "project" }),
            { icon: FolderOpen },
          ),
        }),
        project: () => ProjectView(h, project, opts),
        week: () => WeekView(h, weekDay, model.now, opts),
        day: () => DayView(h, day, model.now, opts),
        calendar: () => CalendarView(h, month, today, opts),
        workouts: (route) =>
          StatsView(
            h, data.overview, route.search, patch, opts, model.timeZone,
          ),
        assets: (route) => h.div.children(
          AssetsView(h),
          route.search.upload === "1" && AssetUploadDialog(h, Message.CloseAssetUpload()),
        ),
        budgets: () => null,
        budgetImport: () => null,
      });
    const fullWidth = view === "week" || view === "calendar";
    return SidebarLayout(h, {
      props: {
        currentPath: PlannerRoute.print(model.route),
        contentClassName:
          "mx-auto grid w-full min-w-0 content-start gap-4 p-(--planner-gutter) [--planner-gutter:clamp(1rem,3vw,2.25rem)]" +
          (fullWidth ? " pb-0" : " max-w-[92rem]"),
        groups: sidebarGroups,
      },
      slots: {
        sidebarHeader: sidebarBrand(h),
        headerActions: h.div
          .class("flex min-w-0 items-center gap-1 sm:gap-2")
          .onMount(ApplyTheme({ theme: model.theme }))
          .children(
            session &&
              h.div
                .class(
                  "flex h-8.5 min-w-0 items-center gap-1 rounded-md bg-brand-wash pe-1 ps-2 sm:gap-2 sm:ps-3",
                )
                .attr("role", "group")
                .attr("aria-label", "Running timer")
                .children(
                  h.span
                    .class(
                      "max-w-12 truncate text-xs font-semibold min-[390px]:max-w-24 sm:max-w-48 sm:text-sm",
                    )
                    .attr("title", trackingLabel)
                    .children(trackingLabel),
                  h.span
                    .class(
                      "shrink-0 text-sm font-medium text-brand tabular-nums",
                    )
                    .attr("role", "timer")
                    .children(
                      `${Math.floor(elapsed / 3600)}:${String(Math.floor(elapsed / 60) % 60).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`,
                    ),
                  h.div.class("flex shrink-0 items-center").children(
                    Button(h, {
                      variant: "ghost",
                      size: "icon-sm",
                      props: { disabled: model.busy },
                      onPress: opts.act(Action.Stop({ id: session.id })),
                    })
                      .attrs({
                        "aria-label": "Stop and save timer",
                        title: "Stop and save",
                      })
                      .children(RecordIcon(h, "stop")),
                    Button(h, {
                      variant: "ghost",
                      size: "icon-sm",
                      props: { disabled: model.busy },
                      onPress: Message.TimerCancelRequested({ id: session.id }),
                    })
                      .attrs({
                        "aria-label": "Cancel timer",
                        title: "Cancel timer",
                      })
                      .children(RecordIcon(h, "close")),
                  ),
                ),
             CreateMenu(h, opts, createDay, {
               dashboard: view === "dashboard",
               compact: session !== undefined,
               projectId: project && !project.archived ? project.id : undefined,
               budgetAction: (kind) => Message.CreateBudget({ kind }),
               assetUploadHref: PlannerRoute.assets.href({ search: { upload: "1" } }),
             }),
            ThemeSwitcher(h, {
              props: { value: model.theme },
              onEmit: {
                ThemeChanged: ({ value }) =>
                  Message.ChangedTheme({ theme: value }),
              },
            }),
          ),
        content: [
            !budgetPage && view !== "assets" && SidebarPageHeader(h, {
             props: {
                title: view === "project" ? (project?.name ?? "Project") : (period?.title ?? labels[view]),
                badge: period?.badge ? { label: period.badge } : undefined,
               description: descriptions[view],
               classes: period?.badge ? {
                 headerMain: "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 [&>span]:order-1",
                 headerText: "contents",
                 description: "order-2 w-full text-sm text-muted-foreground",
               } : undefined,
             },
             slots: {
                actions: period?.navigation,
             },
           }),
          model.notice && h.p.attr("role", "status").children(model.notice),
          model.recordError &&
            Alert(h, { variant: "destructive" })
              .attr("role", "alert")
              .children(AlertTitle(h).children(model.recordError)),
          model.error &&
            !model.editor &&
            !confirming &&
            Alert(h, { variant: "destructive" })
              .attr("role", "alert")
              .children(AlertTitle(h).children(model.error)),
           BudgetImportView(h, {
             key: "budget-flow",
             props: {
               search: budgetPage ? model.route.search : null,
               currentMonth: today.slice(0, 7),
               review: view === "budgetImport",
                create: model.budgetCreate,
              },
              onEmit: { Imported: ({ notice }) => Message.BudgetImported({ notice }) },
           }),
            view === "dashboard" || view === "assets" || budgetPage ? page()
             : !ready ? loading("planner", "Loading…", loadError)
             : fullWidth ? h.div.class("-mx-(--planner-gutter) min-w-0").children(page())
             : page(),
          modal(h, {
             open: editor !== null && !model.editorClosing,
             title: model.workoutImport ? "Import Apple Health" : editor
              ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}`
              : "",
             close: Message.CloseEditor(),
             exited: Message.EditorExited(),
             busy: model.busy || model.workoutImportBusy,
             size: editor?.kind === "task" ? "lg" : undefined,
             hideTitle: editor?.kind === "task",
              body: () => !editor ? null : model.workoutImport
               ? WorkoutsImport(h, {
                   props: {},
                   onEmit: {
                     Back: () => Message.ToggleWorkoutImport({ open: false }),
                     Imported: () => Message.Saved({ notice: "Workouts imported." }),
                     BusyChanged: ({ busy }) => Message.WorkoutImportBusy({ busy }),
                   },
                 })
                : h.div.class("grid gap-3").children(
                    editor.kind === "workout" && editor.id === null && Button(h, {
                      variant: "outline",
                      props: { disabled: model.busy },
                      onPress: Message.ToggleWorkoutImport({ open: true }),
                    }).class("justify-self-start").children(Download(h), "Import Apple Health"),
                    editorForm(h, {
                      editor,
                      projects: data.projects.filter(
                        (project) =>
                          !project.archived ||
                          (editor.id !== null &&
                            ((editor.kind === "block" && project.id === editor.fields.labelId) ||
                              (editor.kind === "task" && project.id === editor.fields.projectId))),
                      ),
                      busy: model.busy,
                      error: confirming ? "" : model.error,
                      projectSettingsOpen: model.projectSettingsOpen,
                      toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
                      openMenu: model.openMenu,
                      menuOpened: opts.menuOpened,
                      menuClosed: opts.menuClosed,
                      changeField: (name, value) =>
                        Message.ChangedEditorField({ name, value }),
                      submit: (fields) =>
                        opts.act(
                          Action.Save({
                            editor: {
                              ...editor,
                              fields:
                                editor.kind === "block"
                                  ? blockFormInstants(fields, editor.fields, model.timeZone)
                                  : editor.kind === "task"
                                    ? { ...fields, projectId: fields.projectId ?? editor.fields.projectId ?? "" }
                                    : fields,
                            },
                          }),
                        ),
                      requestDelete: deletableEditor
                        ? Message.DeleteRequested({ target: deletableEditor })
                        : undefined,
                    }),
                  ),
          }),
          AlertDialog(h, {
            key: "delete-confirmation",
             props: { open: confirming && !model.confirmationClosing },
             onEmit: {
               RequestedOpen: () => undefined,
               RequestedClose: () => Message.CloseConfirmation(),
               Settled: ({ open }) =>
                 open ? undefined : Message.ConfirmationExited(),
             },
            view: (dialog) =>
              dialog.portal(h.div)?.children(
                AlertDialogBackdrop(h, dialog),
                AlertDialogViewport(h, dialog).children(
                  AlertDialogPopup(h, dialog).children(
                     dialog.initialFocus(
                       DialogCloseIcon(h, dialog).attr("disabled", model.busy ? "" : undefined),
                     ),
                     AlertDialogHeader(h, { class: "pr-8" }).children(
                      AlertDialogTitle(h, dialog).children(
                        timerPrompt?._tag === "Discard"
                          ? "Cancel this timer?"
                          : timerPrompt?._tag === "Limit"
                            ? "Time limit reached"
                            : model.deleteTarget?.kind === "project"
                              ? "Delete this project?"
                              : "Delete this item?",
                      ),
                      AlertDialogDescription(h, dialog).children(
                        timerPrompt?._tag === "Discard"
                          ? "The time tracked in this session won’t be saved."
                          : timerPrompt?._tag === "Limit"
                            ? timerPrompt.message
                            : model.deleteTarget?.kind === "project"
                              ? "This removes the project from active tracking. Its recorded time stays on the timeline."
                              : "This action cannot be undone.",
                      ),
                    ),
                    confirming &&
                      model.error &&
                      Alert(h, { variant: "destructive" })
                        .attr("role", "alert")
                        .children(AlertTitle(h).children(model.error)),
                    AlertDialogFooter(h).children(
                      Button(h, {
                        variant:
                          timerPrompt?._tag === "Limit"
                            ? "default"
                            : "destructive",
                        loading: model.busy,
                        onPress: Message.Confirmed(),
                      }).children(
                        timerPrompt?._tag === "Discard"
                          ? model.busy
                            ? "Discarding…"
                            : "Discard timer"
                          : timerPrompt?._tag === "Limit"
                            ? model.busy
                              ? "Starting…"
                              : "Start anyway"
                            : model.busy
                              ? "Deleting…"
                              : model.deleteTarget?.kind === "project"
                                ? "Delete project"
                                : "Delete permanently",
                      ),
                    ),
                  ),
                ),
              ) ?? h.span.attr("hidden", ""),
          }),
        ],
      },
    });
  },
});
