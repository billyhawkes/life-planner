import { Command, Router, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { AlertDialog, Tooltip } from "effect/ui/kit";
import { Clock, Effect, Option, Schema, Stream } from "effect";
import { Loading } from "@krak-stack/registry/loading/html";
import { CircleAlert, CloudCheck, Download, FolderOpen, Inbox, ListTodo, LoaderCircle, RefreshCw, StickyNote } from "@krak-stack/registry/lucide-effect";
import { SidebarLayout } from "@krak-stack/registry/sidebar-layout/html";
import { ThemeSwitcher } from "@krak-stack/registry/theme-switcher/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/effectcn/breadcrumb";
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
import { TooltipPopup, TooltipPositioner } from "@/components/effectcn/tooltip";
import { editorForm, editorPageActions, editorTrash, markdownEditorFields, modal, names, taskProperties } from "@/components/editor";
import { LucideIconView, RecordIcon } from "@/components/record-icon";
import { panel } from "@/components/panel";
import { addRecord, CreateMenu, createEditor, headerCreateMenuKey, projectEditor, recordListSkeleton } from "@/components/records";
import { projectTable, taskTable } from "@/components/planner-tables";
import { formatCalendarDay, instantMillis, plannerDate } from "@/lib/planner-date";
import { blockFormInstants, CancelTimer, CreateBlock, CreateProject, DeleteBlock, DeleteProject, RetryTimeline, StartTimer, StopTimer, TimelineQuery, UpdateBlock, UpdateProject } from "@/services/timeline/client";
import { blockReferenceValue, decodeBlockForm, decodeProjectForm, decodeProjectSettings, TimelineError, TimerTarget } from "@/services/timeline/schema";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { CreateTask, DeleteTask, RetryTasks, TaskQuery, UpdateTask } from "@/services/tasks/client";
import { decodeTaskForm } from "@/services/tasks/schema";
import { CreateNote, DeleteNote, NoteQuery, RetryNotes, UpdateNote } from "@/services/notes/client";
import { decodeNoteForm } from "@/services/notes/schema";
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
import { newNoteForm, NoteEditor } from "@/routes/notes/editor";
import { newNoteId } from "@/routes/notes/route";
import { NotesView } from "@/routes/notes/view";
import { ProjectView } from "@/routes/projects/view";
import { StatsSearch } from "@/routes/workouts/route";
import { StatsView } from "@/routes/workouts/view";
import { AssetsView, AssetUploadDialog } from "@/services/assets/client";
import { WorkoutsImport } from "@/services/workouts/client/import-form";
import { WeekView } from "@/routes/week/view";
import { habitScheduleFor, timelineScope, workoutScheduleFor, workoutStatsFor, type PlannerData } from "./view-data";
import { Action, DeleteTarget, Editor, backgroundRecordKey, deleteTargetFor, recordKey, taskEditor } from "./editor-state";
import { ApplyTheme, PlannerTheme } from "./theme";
import { labels, sidebarBrand, sidebarGroups } from "./sidebar";
import { AutosaveDraft, decodeNoteChanges, decodeProjectChanges, decodeTaskChanges, isProjectDetail, WarnBeforeLeaving } from "./autosave";

const autosaveResult = {
  key: Schema.String,
  revision: Schema.Number,
  failed: Schema.Boolean,
  fields: AutosaveDraft.fields.fields,
};
const timedAutosaveResult = { ...autosaveResult, startedAt: Schema.Number };

const Message = UiSchema.TaggedEnum({
  RequestedRetry: { source: Schema.Literals(["timeline", "habits", "workouts", "notes"]) },
  RequestedTaskRetry: {},
  Routed: { route: PlannerRoute },
  ChangedStatsFilter: {
    search: StatsSearch,
  },
  Edit: { editor: Editor },
  OpenNote: { id: Schema.String },
  OpenRecordPage: { kind: Schema.Literals(["task", "project"]), id: Schema.String },
  NoteCreated: { id: Schema.String },
  NoteDeleted: { id: Schema.String },
  CreateBudget: { kind: BudgetCreateKind },
  CloseAssetUpload: {},
  ToggleWorkoutImport: { open: Schema.Boolean },
  WorkoutImportBusy: { busy: Schema.Boolean },
  WorkoutImportExited: {},
  ChangedEditorField: { name: Schema.String, value: Schema.String },
  ChangedTaskPageField: { id: Schema.String, name: Schema.String, value: Schema.String },
  ChangedProjectPageField: { id: Schema.String, name: Schema.String, value: Schema.String },
  ChangedNote: { id: Schema.String, fields: Schema.Record(Schema.String, Schema.String) },
  AutosaveDue: { key: Schema.String, revision: Schema.Number, startedAt: Schema.Number },
  AutosaveResponded: timedAutosaveResult,
  AutosaveSettled: autosaveResult,
  RetryAutosave: { key: Schema.String },
  ToggledProjectSettings: { open: Schema.Boolean },
  SaveProjectSettings: { id: Schema.String, fields: Editor.fields.fields },
  ProjectSettingsSaved: { id: Schema.String },
  CloseEditor: {},
  ExpandEditor: { kind: Schema.Literals(["task", "project", "note"]), id: Schema.String },
  EditorExited: {},
  CloseConfirmation: {},
  ConfirmationExited: {},
  Acted: { action: Action },
  RecordSettled: { key: Schema.String, error: Schema.optional(Schema.String) },
  Confirmed: {},
  DeleteRequested: { target: DeleteTarget },
  TimerCancelRequested: { id: Schema.String },
  TimerLimitReached: { target: TimerTarget, message: Schema.String },
  TimerSaved: {},
  Saved: { notice: Schema.String, deletedRecord: Schema.optionalKey(DeleteTarget) },
  BudgetImported: { notice: Schema.String },
  BudgetBusyChanged: { busy: Schema.Boolean },
  SaveFailed: { message: Schema.String },
  Tick: { now: Schema.Number },
  ChangedTheme: { theme: PlannerTheme },
  RequestedOpenPlannerMenu: { key: Schema.String },
  RequestedClosePlannerMenu: { key: Schema.String },
});

const waitForAutosave = Command.make(
  "WaitForAutosave",
  { args: { key: Schema.String, revision: Schema.Number } },
  (args) => Effect.gen(function* () {
    yield* Effect.sleep("500 millis");
    const startedAt = yield* Clock.currentTimeMillis;
    return Message.AutosaveDue({ ...args, startedAt });
  }),
);

const finishAutosave = Command.make(
  "FinishAutosave",
  { args: timedAutosaveResult },
  ({ startedAt, ...result }) => Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const elapsed = Math.max(0, now - startedAt);
    if (elapsed < 200) yield* Effect.sleep(200 - elapsed);
    return Message.AutosaveSettled(result);
  }),
);

const autosaveIndicators = {
  waiting: { icon: LoaderCircle, label: "Changes pending…" },
  saving: { icon: LoaderCircle, label: "Saving changes…" },
  invalid: { icon: CircleAlert, label: "Unsaved changes" },
  saved: { icon: CloudCheck, label: "Last save successful" },
};

const displayedAutosaveStatus = (draft: AutosaveDraft | undefined) =>
  draft?.status === "waiting" ? draft.waitingError ?? draft.status : draft?.status;

const queueAutosave = (
  model: { autosaves: Readonly<Record<string, AutosaveDraft>>; autosaveRevision: number },
  kind: AutosaveDraft["kind"],
  id: string,
  fields: AutosaveDraft["fields"],
) => {
  const key = recordKey(kind, id);
  const previous = model.autosaves[key];
  const previousStatus = displayedAutosaveStatus(previous);
  const revision = model.autosaveRevision + 1;
  const draft = AutosaveDraft.make({
    kind,
    id,
    revision,
    fields: { ...previous?.fields, ...fields },
    status: previous?.status === "saving" ? "saving" : "waiting",
    waitingError: previousStatus === "failed" || previousStatus === "invalid" ? previousStatus : undefined,
  });
  return {
    changes: { autosaveRevision: revision, autosaves: { ...model.autosaves, [key]: draft } },
    command: waitForAutosave.make({ key, revision }),
  };
};

const withoutAutosave = (drafts: Readonly<Record<string, AutosaveDraft>>, key: string) =>
  Object.fromEntries(Object.entries(drafts).filter(([draftKey]) => key !== draftKey));

const TimerPrompt = UiSchema.TaggedEnum({
  Discard: { id: Schema.String },
  Limit: { target: TimerTarget, message: Schema.String },
});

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
    .class("flex shrink-0 items-center gap-1")
    .children(
      (["previous", "next"] as const).map((direction) => {
        const previous = direction === "previous";
        return h.a
          .key(direction)
          .class(
            buttonVariants({
              variant: "outline",
               size: "icon-sm",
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
  const isTimer = action._tag === "Start" || action._tag === "Stop" || action._tag === "CancelTimer";
  const result = Command.match({
    onSuccess: () => isTimer ? Message.TimerSaved() : succeeded(""),
    onFailure: (error: unknown) => error instanceof TimelineError
      ? action._tag === "Start" && !action.confirmMaximum && error.maximumReached
        ? Message.TimerLimitReached({ target: action, message: error.message })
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
        case "task": return id ? undefined : save(decodeTaskForm(fields),
          (payload) => CreateTask.make({ payload }).pipe(result));
        case "note": return id ? undefined : save(decodeNoteForm(fields),
          (payload) => CreateNote.make({ payload }).pipe(Command.match({
              onSuccess: ({ id }) => Message.NoteCreated({ id }),
              onFailure: () => failed("The note could not be saved. Please try again."),
            })));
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
        case "task": return DeleteTask.make(args).pipe(Command.match({
           onSuccess: () => Message.Saved({ notice: "", deletedRecord: { kind: "task", id: action.id } }),
          onFailure: () => failed("The task could not be deleted. Please try again."),
        }));
        case "note": return DeleteNote.make(args).pipe(Command.match({
          onSuccess: () => Message.NoteDeleted({ id: action.id }),
          onFailure: () => failed("The note could not be deleted. Please try again."),
        }));
        case "habit": return DeleteHabit.make(args).pipe(result);
        case "workout": return DeleteWorkout.make(args).pipe(result);
        case "project": return DeleteProject.make(args).pipe(Command.match({
          onSuccess: () => Message.Saved({ notice: "", deletedRecord: { kind: "project", id: action.id } }),
          onFailure: (error) => failed(error instanceof TimelineError ? error.message : "The project could not be deleted. Please try again."),
        }));
        case "block": return DeleteBlock.make(args).pipe(result);
      }
    }
    case "UpdateTask": return UpdateTask.make({ params: { id: action.id }, payload: action.payload }).pipe(result);
    case "UpdateProjectStatus":
      return UpdateProject.make({ params: { id: action.id }, payload: { status: action.status } }).pipe(result);
    case "CompleteHabit": return CompleteHabit.make({
      id: action.id, date: action.date, completed: action.completed, schedule: habitScheduleFor(route, today),
    }).pipe(result);
    case "UpdateWorkout": return UpdateWorkout.make({
      id: action.id, payload: action.payload, schedule: workoutScheduleFor(route, today), moveTo: action.moveTo,
    }).pipe(result);
    case "AdjustBlock": return UpdateBlock.make({
      id: action.id, payload: action.payload, scope: timelineScope(route),
    }).pipe(result);
    case "Start": {
      const { _tag, ...payload } = action;
      return StartTimer.make({ payload }).pipe(result);
    }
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
    taskPageOrigin: Schema.NullOr(Schema.Struct({ id: Schema.String, route: PlannerRoute })),
    autosaves: Schema.Record(Schema.String, AutosaveDraft),
    autosaveRevision: Schema.Number,
    workoutImport: Schema.NullOr(Schema.Literals(["open", "closing"])),
    workoutImportBusy: Schema.Boolean,
    budgetCreate: Schema.NullOr(BudgetCreateRequest),
    budgetBusy: Schema.Boolean,
    deleteTarget: Schema.NullOr(DeleteTarget),
    timerPrompt: Schema.NullOr(TimerPrompt),
    confirmationClosing: Schema.Boolean,
    confirmationInEditor: Schema.Boolean,
    busy: Schema.Boolean,
    pendingRecords: Schema.Array(Schema.String),
    recordError: Schema.String,
    error: Schema.String,
    notice: Schema.String,
    now: Schema.Number,
    timeZone: Schema.String,
    openMenu: Schema.NullOr(Schema.String),
    projectSettingsOpen: Schema.Boolean,
    projectPageSettings: Editor.fields.fields,
    theme: PlannerTheme,
  }).annotate({ identifier: "LifePlannerModel" }),
  message: Message,
  queries: {
    notes: {
      query: NoteQuery,
      restore: false,
      args: ({ model }) => model.route._tag === "dashboard" ||
        (model.route._tag === "note" && model.route.params.id !== newNoteId) ? {} : undefined,
    },
    tasks: {
      query: TaskQuery,
      restore: false,
      args: ({ model }) =>
        model.editor?.kind !== "block" &&
        ["workouts", "budgets", "budgetImport", "assets", "notes", "note", "projects"].includes(model.route._tag)
          ? undefined
          : {},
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
    taskPageOrigin: null,
    autosaves: {},
    autosaveRevision: 0,
    workoutImport: null,
    workoutImportBusy: false,
    budgetCreate: null,
    budgetBusy: false,
    deleteTarget: null,
    timerPrompt: null,
    confirmationClosing: false,
    confirmationInEditor: false,
    busy: false,
    pendingRecords: [],
    recordError: "",
    error: "",
    notice: "",
    now: props.now,
    timeZone: props.timeZone,
    openMenu: null,
    projectSettingsOpen: false,
    projectPageSettings: {},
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
      if (source === "notes") return $.run(RetryNotes.make({}));
      const args = habitScheduleFor($.model.route, plannerDate($.model.now, $.model.timeZone));
      return args ? $.run(RetryHabits.make(args)) : $.model;
    },
    Routed: ($, { route }) => {
      const { editor, editorClosing, projectSettingsOpen } = $.model;
      const projectEditor = route._tag === "project" && editor?.kind === "project" &&
        editor.id === route.params.id && !editorClosing ? editor : null;
      return $.evolve({
        route,
        projectSettingsOpen: projectEditor !== null && projectSettingsOpen,
        projectPageSettings: projectEditor === null ? {} : Object.fromEntries(
          Object.entries(projectEditor.fields).filter(([name]) => !isProjectDetail(name)),
        ),
        editorClosing: editor !== null,
        workoutImport: $.model.workoutImport === null ? null : "closing",
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        recordError: "",
        openMenu: null,
      });
    },
    ChangedStatsFilter: ($, { search }) =>
      $.model.route._tag === "workouts"
        ? $.run(
            Router.patchSearch(PlannerRoute, $.model.route, search, {
              history: "push",
            }).pipe(Command.asNoop),
          )
        : $.model,
    Edit: ($, { editor }) => {
      if ($.model.busy || (editor.id !== null && $.model.pendingRecords.includes(recordKey(editor.kind, editor.id)))) return $.model;
      return $.evolve({
            editor: editor.id === null ? editor : {
              ...editor,
              fields: { ...editor.fields, ...$.model.autosaves[recordKey(editor.kind, editor.id)]?.fields },
            },
            editorClosing: false,
            workoutImport: null,
            workoutImportBusy: false,
            projectSettingsOpen: false,
            openMenu: null,
            error: "",
            notice: "",
          });
    },
    OpenNote: ($, { id }) =>
      $.run(Router.push(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop)),
    OpenRecordPage: ($, { kind, id }) => {
      const params = { id };
      return kind === "project"
        ? $.run(Router.push(PlannerRoute, PlannerRoute.project({ params })).pipe(Command.asNoop))
        : $.evolve({ taskPageOrigin: { id, route: $.model.route } })
          .run(Router.push(PlannerRoute, PlannerRoute.task({ params })).pipe(Command.asNoop));
    },
    NoteCreated: ($, { id }) => {
      const { route } = $.model;
      const next = $.evolve({
        busy: false,
        notice: "Note saved.",
        editorClosing: $.model.editor?.kind === "note" || $.model.editorClosing,
      });
      return route._tag === "note" && route.params.id === newNoteId
        ? next.run(Router.replace(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop))
        : next;
    },
    NoteDeleted: ($, { id }) => {
      const { route, editor, editorClosing } = $.model;
      const next = $.evolve({
        busy: false,
        editorClosing: editorClosing || (editor?.kind === "note" && editor.id === id),
        confirmationClosing: true,
        notice: "Note deleted.",
        autosaves: withoutAutosave($.model.autosaves, recordKey("note", id)),
      });
      return route._tag === "note" && route.params.id === id
        ? next.run(Router.replace(PlannerRoute, PlannerRoute.notes()).pipe(Command.asNoop))
        : next;
    },
    CreateBudget: ($, { kind }) => $.evolve({
      openMenu: null,
      budgetCreate: { kind, sequence: ($.model.budgetCreate?.sequence ?? 0) + 1 },
    }),
    CloseAssetUpload: ($) => $.model.route._tag === "assets"
      ? $.run(Router.replace(PlannerRoute, PlannerRoute.assets()).pipe(Command.asNoop))
      : $.model,
    BudgetImported: ($, { notice }) => {
      const { route } = $.model;
      const next = $.evolve({ notice, budgetBusy: false });
      if (route._tag !== "budgetImport") return next;
      const { month } = route.search;
      return next.run(Router.replace(PlannerRoute, PlannerRoute.budgets({
        search: { tab: "log", ...(month === undefined ? {} : { month }) },
      })).pipe(Command.asNoop));
    },
    BudgetBusyChanged: ($, { busy }) => $.evolve({ budgetBusy: busy }),
    ToggleWorkoutImport: ($, { open }) => {
      const expectedStatus = open ? null : "open";
      return $.model.workoutImportBusy || $.model.editorClosing || $.model.workoutImport !== expectedStatus
        ? $.model
        : $.evolve({ workoutImport: open ? "open" : "closing" });
    },
    WorkoutImportBusy: ($, { busy }) => $.evolve({ workoutImportBusy: busy }),
    WorkoutImportExited: ($) =>
      $.model.workoutImport === "closing"
        ? $.evolve({ workoutImport: null, workoutImportBusy: false })
        : $.model,
    ToggledProjectSettings: ($, { open }) => $.evolve({ projectSettingsOpen: open }),
    SaveProjectSettings: ($, { id, fields }) => {
      const { editor, busy, editorClosing, projectSettingsOpen, route } = $.model;
      const inDialog = editor?.kind === "project" && editor.id === id && !editorClosing;
      const onPage = route._tag === "project" && route.params.id === id && (!editor || editorClosing);
      if (busy || !projectSettingsOpen || (!inDialog && !onPage)) return $.model;
      const payload = decodeProjectSettings(fields);
      if (payload._tag === "None") return $.evolve({ error: "Check the additional settings and try again." });
      return $.evolve({ busy: true, error: "" }).run(
        UpdateProject.make({ params: { id }, payload: payload.value }).pipe(Command.match({
          onSuccess: () => Message.ProjectSettingsSaved({ id }),
          onFailure: (error) => Message.SaveFailed({
            message: error instanceof TimelineError ? error.message : "Could not save project settings. Try again.",
          }),
        })),
      );
    },
    ProjectSettingsSaved: ($, { id }) => {
      const { route, editor } = $.model;
      return $.evolve({
        busy: false,
        error: "",
        ...(route._tag === "project" && route.params.id === id && !editor ? { projectPageSettings: {} } : {}),
      });
    },
    ChangedEditorField: ($, { name, value }) => {
      const { editor, editorClosing, busy } = $.model;
      if (!editor || editorClosing || busy || editor.fields[name] === value) return $.model;
      const updated = { ...editor, fields: { ...editor.fields, [name]: value } };
      if (editor.id === null || (editor.kind !== "task" && (editor.kind !== "project" || !isProjectDetail(name))))
        return $.evolve({ editor: updated });
      const autosave = queueAutosave($.model, editor.kind, editor.id, { [name]: value });
      return $.evolve({ editor: updated, ...autosave.changes }).run(autosave.command);
    },
    ChangedNote: ($, { id, fields }) => {
      if ($.model.busy) return $.model;
      const autosave = queueAutosave($.model, "note", id, fields);
      return $.evolve({ ...autosave.changes, notice: "" }).run(autosave.command);
    },
    ChangedTaskPageField: ($, { id, name, value }) => {
      if ($.model.busy || $.model.route._tag !== "task" || $.model.route.params.id !== id) return $.model;
      const autosave = queueAutosave($.model, "task", id, { [name]: value });
      return $.evolve(autosave.changes).run(autosave.command);
    },
    ChangedProjectPageField: ($, { id, name, value }) => {
      if ($.model.busy || $.model.route._tag !== "project" || $.model.route.params.id !== id) return $.model;
      if (!isProjectDetail(name))
        return $.evolve({ projectPageSettings: { ...$.model.projectPageSettings, [name]: value } });
      const autosave = queueAutosave($.model, "project", id, { [name]: value });
      return $.evolve(autosave.changes).run(autosave.command);
    },
    AutosaveDue: ($, { key, revision, startedAt }) => {
      const draft = $.model.autosaves[key];
      if (!draft || draft.revision !== revision || draft.status !== "waiting" ||
        $.model.pendingRecords.includes(key)) return $.model;
      const attempt = { key, revision, startedAt, fields: draft.fields };
      const result = Command.match({
        onSuccess: () => Message.AutosaveResponded({ ...attempt, failed: false }),
        onFailure: () => Message.AutosaveResponded({ ...attempt, failed: true }),
      });
      const params = { id: draft.id };
       const command = draft.kind === "task"
         ? Option.map(decodeTaskChanges(draft.fields), (payload) => UpdateTask.make({ params, payload }).pipe(result))
         : draft.kind === "project"
           ? Option.map(decodeProjectChanges(draft.fields), (payload) => UpdateProject.make({ params, payload }).pipe(result))
           : Option.map(decodeNoteChanges(draft.fields), (payload) => UpdateNote.make({ params, payload }).pipe(result));
      if (command._tag === "None") {
        return $.evolve({ autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "invalid" } } });
      }
      return $.evolve({ autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "saving" } } })
        .run(command.value);
    },
    AutosaveResponded: ($, { key, revision, startedAt, failed, fields }) =>
      $.run(finishAutosave.make({ key, revision, startedAt, failed, fields })),
    AutosaveSettled: ($, { key, revision, failed, fields: submitted }) => {
      const draft = $.model.autosaves[key];
      if (!draft) return $.model;
      if (draft.revision !== revision) {
        const fields = failed ? draft.fields
          : Object.fromEntries(Object.entries(draft.fields).filter(([name, value]) => submitted[name] !== value));
        if (Object.keys(fields).length === 0) {
          return $.evolve({ autosaves: withoutAutosave($.model.autosaves, key) });
        }
        return $.evolve({
          autosaves: { ...$.model.autosaves, [key]: { ...draft, fields, status: "waiting", waitingError: failed ? "failed" : undefined } },
        })
          .run(waitForAutosave.make({ key, revision: draft.revision }));
      }
      return $.evolve({
        autosaves: failed
          ? { ...$.model.autosaves, [key]: { ...draft, status: "failed" } }
          : withoutAutosave($.model.autosaves, key),
      });
    },
    RetryAutosave: ($, { key }) => {
      const draft = $.model.autosaves[key];
      if (draft?.status !== "failed") return $.model;
      return $.evolve({ autosaves: { ...$.model.autosaves, [key]: { ...draft, status: "waiting", waitingError: "failed" } } })
        .run(waitForAutosave.make({ key, revision: draft.revision }));
    },
    CloseEditor: ($) =>
      $.model.busy || $.model.workoutImportBusy || !$.model.editor || $.model.editorClosing
        ? $.model
        : $.evolve({ editorClosing: true, openMenu: null, error: "" }),
    ExpandEditor: ($, { kind, id }) => {
      const { route, editor, editorClosing, busy } = $.model;
      if (busy || editorClosing || editor?.kind !== kind || editor.id !== id) return $.model;
      if (kind === "note") {
        return $.run(Router.push(PlannerRoute, PlannerRoute.note({ params: { id } })).pipe(Command.asNoop));
      }
      if (kind === "project") {
        return $.run(Router.push(PlannerRoute, PlannerRoute.project({ params: { id } })).pipe(Command.asNoop));
      }
      return $.evolve({ taskPageOrigin: { id, route }, openMenu: null }).run(
        Router.push(PlannerRoute, PlannerRoute.task({ params: { id } })).pipe(Command.asNoop),
      );
    },
    // Closing only changes `open`; keep the dialog's payload until it exits.
    EditorExited: ($) =>
      $.model.editorClosing
        ? $.evolve({ editor: null, editorClosing: false, workoutImport: null, workoutImportBusy: false })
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
            confirmationInEditor: false,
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
      if (key) {
        const status = $.model.autosaves[key]?.status;
        if ($.model.pendingRecords.includes(key) || status === "waiting" || status === "saving") return $.model;
      }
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
    RecordSettled: ($, { key, error }) => {
      const next = $.evolve({
        pendingRecords: $.model.pendingRecords.filter(
          (pending) => pending !== key,
        ),
        ...(error ? { recordError: error } : {}),
      });
      const autosave = $.model.autosaves[key];
      return autosave?.status === "waiting"
        ? next.run(waitForAutosave.make({ key, revision: autosave.revision }))
        : next;
    },
    DeleteRequested: ($, { target }) =>
      $.model.busy || $.model.pendingRecords.includes(recordKey(target.kind, target.id))
        ? $.model
        : $.evolve({
            deleteTarget: target,
             timerPrompt: null,
             confirmationClosing: false,
             confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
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
             confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
            openMenu: null,
            error: "",
          }),
    TimerLimitReached: ($, { target, message }) =>
      $.evolve({
        busy: false,
        deleteTarget: null,
         timerPrompt: TimerPrompt.Limit({ target, message }),
         confirmationClosing: false,
         confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
      }),
    Confirmed: ($) => {
      const { deleteTarget, timerPrompt } = $.model;
      const target =
        timerPrompt?._tag === "Discard"
          ? Action.CancelTimer({ id: timerPrompt.id })
          : timerPrompt?._tag === "Limit"
            ? Action.Start({
                 ...timerPrompt.target,
                confirmMaximum: true,
              })
            : deleteTarget && Action.Delete(deleteTarget);
      if ($.model.busy || $.model.confirmationClosing || !target ||
        (target._tag === "Delete" && $.model.pendingRecords.includes(recordKey(target.kind, target.id))))
        return $.model;
      const command = mutate(target, $.model.route, plannerDate($.model.now, $.model.timeZone));
      return command ? $.evolve({ busy: true, error: "" }).run(command) : $.model;
    },
    TimerSaved: ($) => $.evolve({
      busy: false,
      confirmationClosing: $.model.timerPrompt !== null,
      error: "",
    }),
    Saved: ($, { notice, deletedRecord }) => {
      const next = $.evolve({
        busy: false,
        workoutImport: $.model.workoutImport === null ? null : "closing",
        workoutImportBusy: false,
        editorClosing: $.model.editor !== null,
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        notice,
        autosaves: deletedRecord === undefined ? $.model.autosaves
          : withoutAutosave($.model.autosaves, recordKey(deletedRecord.kind, deletedRecord.id)),
      });
      const { route, taskPageOrigin } = $.model;
      if (deletedRecord?.kind === "project" && route._tag === "project" && route.params.id === deletedRecord.id)
        return next.run(Router.replace(PlannerRoute, PlannerRoute.projects()).pipe(Command.asNoop));
      return deletedRecord?.kind === "task" && route._tag === "task" && route.params.id === deletedRecord.id
        ? next.run(Router.replace(PlannerRoute, taskPageOrigin?.id === deletedRecord.id
            ? taskPageOrigin.route : PlannerRoute.dashboard()).pipe(Command.asNoop))
        : next;
    },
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
    const markdownEditor = editor?.kind === "task" || editor?.kind === "note" || editor?.kind === "project";
    const editorSaveError = (key: string, label: string, detail: string, retry?: typeof Message.Type) =>
      Tooltip(h, {
        key,
        props: { open: model.openMenu === key, describesTrigger: true, side: "bottom" },
        onEmit: (event) => {
          if (event._tag === "RequestedOpen") return Message.RequestedOpenPlannerMenu({ key });
          if (event._tag === "RequestedClose") return Message.RequestedClosePlannerMenu({ key });
        },
        view: (tooltip) => h.span.class("inline-flex shrink-0").children(
          Button(h, {
            element: tooltip.trigger(h.button),
            variant: "ghost",
            size: "icon-sm",
            class: "text-destructive",
            props: { type: "button" },
            onPress: retry ?? Message.RequestedOpenPlannerMenu({ key }),
          }).attr("aria-label", label).children(retry ? RefreshCw(h) : CircleAlert(h)),
          h.span.class("sr-only").attr("role", "status").children(detail),
          TooltipPositioner(h, tooltip).children(TooltipPopup(h, tooltip).children(detail)),
        ),
      });
    const autosaveIndicator = (kind: AutosaveDraft["kind"], id: string) => {
      const key = recordKey(kind, id);
      const status = displayedAutosaveStatus(model.autosaves[key]);
      if (kind !== "note" && status === "invalid") {
        return editorSaveError(`sync:${key}`, "Unsaved changes",
          kind === "task" ? "Check the task title and notes." : "Check the project name and notes.");
      }
      if (kind !== "note" && status === "failed") {
        return editorSaveError(`sync:${key}`, "Retry saving changes", "Could not save. Retry saving changes.",
          Message.RetryAutosave({ key }));
      }
      if (status === "failed") {
        return Button(h, {
          variant: "ghost",
          size: "icon-sm",
          class: "text-destructive",
          props: { type: "button" },
          onPress: Message.RetryAutosave({ key }),
        }).attrs({ "aria-label": "Retry saving changes", title: "Could not save. Retry saving changes." }).children(RefreshCw(h));
      }
      const { icon, label } = autosaveIndicators[status ?? "saved"];
      return h.span.class("inline-flex size-7 shrink-0 items-center justify-center text-muted-foreground")
        .attrs({ role: "status", title: label })
        .children(
          h.span.class(status === "saving" && "motion-safe:animate-spin", status === "invalid" && "text-destructive")
            .children(icon(h, { size: 16 })),
          h.span.class("sr-only").children(label),
        );
    };
    const noteAutosaveFeedback = (id: string) => {
      switch (displayedAutosaveStatus(model.autosaves[recordKey("note", id)])) {
        case "invalid":
          return h.p.class("text-sm text-destructive").attr("role", "alert")
            .children("Enter a name to save this note.");
        case "failed":
          return h.p.class("text-sm text-destructive").attr("role", "alert").children("Changes could not be saved.");
        default:
          return null;
      }
    };
    const deletableEditor = editor && deleteTargetFor(editor);
    const modalNoteId = editor?.kind === "note" ? editor.id : null;
    const view = model.route._tag;
    const today = plannerDate(model.now, model.timeZone);
    const schedule = workoutScheduleFor(model.route, today);
    const day = schedule?.day ?? today;
    const month = schedule?.month ?? today.slice(0, 7);
    const { timeline, tasks: taskResult, habits, workouts, stats } = h.queries;
    const search = (model.route._tag === "dashboard" ? model.route.search.search ?? "" : schedule?.search ?? "")
      .trim().toLowerCase();
    const allTasks = taskResult._tag === "Success" ? taskResult.value : [];
    const tasks = allTasks.filter((task) => `${task.title} ${task.notes}`.toLowerCase().includes(search));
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
    const notesPage = view === "notes" || view === "note";
    const tasksRequired = view !== "workouts" && view !== "assets" && !notesPage && !budgetPage;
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
    const projectDraft = projectId === undefined ? undefined : model.autosaves[recordKey("project", projectId)]?.fields;
    const noteId = model.route._tag === "note" && model.route.params.id !== newNoteId ? model.route.params.id : null;
    const noteResult = h.queries.notes;
    const note = noteResult._tag === "Success" ? noteResult.value.find(({ id }) => id === noteId) : undefined;
    const noteDraft = noteId === null ? undefined : model.autosaves[recordKey("note", noteId)]?.fields;
    const taskId = model.route._tag === "task" ? model.route.params.id : undefined;
    const pageTask = taskId === undefined ? undefined : allTasks.find(({ id }) => id === taskId);
    const taskDraft = taskId ? model.autosaves[recordKey("task", taskId)]?.fields : undefined;
    const opts = {
      allTasks,
      data,
      timeZone: model.timeZone,
      busy: model.busy,
      edit: (editor: Editor) => Message.Edit({ editor }),
      remove: (target: DeleteTarget) => Message.DeleteRequested({ target }),
      act: (action: Action) => Message.Acted({ action }),
      pendingRecords: [
        ...model.pendingRecords,
        ...Object.entries(model.autosaves).flatMap(([key, draft]) =>
           draft.kind !== "note" && (draft.status === "waiting" || draft.status === "saving") ? [key] : [],
        ),
      ],
      openMenu: model.openMenu,
      menuOpened: (key: string) => Message.RequestedOpenPlannerMenu({ key }),
      menuClosed: (key: string) => Message.RequestedClosePlannerMenu({ key }),
    };
    const patch = (search: typeof StatsSearch.Type) =>
      Message.ChangedStatsFilter({ search });
    const session = data.blocks.find((block) => block.endTime === null);
    const editorTimer = (kind: "task" | "project", id: string, name: string) => {
      const running = session && session.referenceType === kind && session.referenceId === id;
      const label = `${running ? "Stop" : "Start"} timer for ${name}`;
      return Button(h, {
        variant: running ? "secondary" : "ghost",
        size: "icon-sm",
        class: "text-muted-foreground",
        props: { type: "button", disabled: model.busy || timeline._tag !== "Success" },
        onPress: opts.act(running ? Action.Stop({ id: session.id }) : Action.Start({
          referenceType: kind, referenceId: id,
          confirmMaximum: false,
        })),
      }).attrs({ "aria-label": label, title: label }).children(RecordIcon(h, running ? "stop" : "play"));
    };
    const modalTimer = editor && editor.id !== null && (editor.kind === "project" || editor.kind === "task")
      ? editorTimer(editor.kind, editor.id, editor.fields[editor.kind === "task" ? "title" : "name"] || editor.kind)
      : undefined;
    const trackingLabel = (session?.referenceType === "task"
      ? allTasks.find((task) => task.id === session.referenceId)?.title
      : data.projects.find((project) => project.id === session?.referenceId)?.name) ?? "Time tracking";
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
    const route = model.route;
    const pageHeader: { title: string; parent?: { label: string; href: string } } = PlannerRoute.match(route, {
      dashboard: () => ({ title: labels.dashboard }),
      tasks: () => ({ title: labels.tasks }),
      projects: () => ({ title: labels.projects }),
      day: () => ({ title: period?.title ?? labels.day, parent: { label: labels.day, href: PlannerRoute.day.href() } }),
      week: () => ({ title: period?.title ?? labels.week, parent: { label: labels.week, href: PlannerRoute.week.href() } }),
      calendar: () => ({ title: period?.title ?? labels.calendar, parent: { label: labels.calendar, href: PlannerRoute.calendar.href() } }),
      project: () => ({
        title: (projectDraft?.name ?? project?.name)?.trim() || "Project",
         parent: { label: labels.projects, href: PlannerRoute.projects.href() },
      }),
      notes: () => ({ title: labels.notes }),
      note: () => ({
        title: noteId === null ? "New note" : (noteDraft?.name ?? note?.name)?.trim() || "Note",
        parent: { label: labels.notes, href: PlannerRoute.notes.href() },
      }),
      task: () => ({
        title: (taskDraft?.title ?? pageTask?.title)?.trim() || "Task",
        parent: { label: labels.tasks, href: PlannerRoute.tasks.href() },
      }),
      workouts: () => ({ title: labels.workouts }),
      assets: () => ({ title: "Assets" }),
      budgets: () => ({ title: labels.budgets }),
      budgetImport: ({ search: { accountId: _accountId, assetId: _assetId, ...search } }) => ({
        title: "Import statement",
        parent: { label: labels.budgets, href: PlannerRoute.budgets.href({ search }) },
      }),
    });
    const statementAction = route._tag === "budgetImport"
      ? route.search.assetId ? "Choose another statement" : "Choose statement"
      : null;
    const heading = h.h1.class("min-w-0 truncate text-sm font-semibold text-foreground sm:text-base")
      .attrs({ title: pageHeader.title, "aria-current": pageHeader.parent ? "page" : undefined })
      .children(pageHeader.title);
    const createDay =
      view === "week"
        ? weekSelectedDay
        : view === "calendar" && !today.startsWith(month)
           ? `${month}-01`
          : day;
    const hasWorkoutTabs = view === "workouts" && ready && data.overview !== null;
    const notices = h.div.class("contents").children(
      model.notice && h.p.attr("role", "status").children(model.notice),
      model.recordError && Alert(h, { variant: "destructive" })
        .attr("role", "alert")
        .children(AlertTitle(h).children(model.recordError)),
      model.error && !model.editor && !confirming && Alert(h, { variant: "destructive" })
        .attr("role", "alert")
        .children(AlertTitle(h).children(model.error)),
    );
    const notesPanel = () => panel(
      h, "Notes",
      noteResult._tag === "Success"
        ? noteResult.value.length > 0
          ? h.ul.class("grid gap-1").children(noteResult.value.slice(0, 5).map(({ id, name }) =>
              h.li.key(id).class("min-w-0").children(
                Button(h, {
                  variant: "ghost",
                  class: "w-full min-w-0 justify-start px-2",
                  onPress: opts.edit({ kind: "note", id, fields: {} }),
                }).children(h.span.class("truncate").children(name)),
              ),
            ))
          : h.p.class("text-sm text-muted-foreground").children("No notes yet.")
        : loading("dashboard-notes", "Loading notes…", noteResult._tag === "Failure"
          ? { message: "Could not load notes.", retry: Message.RequestedRetry({ source: "notes" }) }
          : undefined),
      {
        icon: StickyNote,
        action: addRecord(h, opts, createEditor("note", ""), "Add note"),
      },
    );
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
          notes: notesPanel(),
        }),
        tasks: () => h.section.class("grid min-w-0 gap-3").children(
          taskError || timelineError
            ? loading("tasks-table", "Loading tasks…", taskError ?? timelineError)
            : taskTable(h, allTasks, data.projects, taskResult._tag !== "Success" || timeline._tag !== "Success",
              (id) => Message.OpenRecordPage({ kind: "task", id })),
        ),
        projects: () => h.section.class("grid min-w-0 gap-3").children(
          timelineError
            ? loading("projects-table", "Loading projects…", timelineError)
            : projectTable(h, data.projects, timeline._tag !== "Success",
              (id) => Message.OpenRecordPage({ kind: "project", id })),
        ),
        project: ({ params: { id } }) => {
          if (!project) return timeline._tag === "Success"
            ? h.p.class("text-muted-foreground").children("Project not found.")
            : loading("project-details", "Loading project…", timelineError);
          const populated = projectEditor(project);
          return ProjectView(h, project, opts, editorForm(h, {
            ...opts,
             scope: "project-page",
             projectPage: true,
            nameActions: project.archived ? undefined
              : h.div.class("flex shrink-0 items-center gap-1").attrs({ role: "group", "aria-label": "Project actions" }).children(
                  autosaveIndicator("project", project.id),
                  editorTimer("project", project.id, project.name),
                  editorTrash(h, "Delete project", opts.remove({ kind: "project", id: project.id }),
                    model.busy || opts.pendingRecords.includes(recordKey("project", project.id))),
                ),
            editor: {
              ...populated,
              kind: "project",
              fields: { ...populated.fields, ...projectDraft, ...model.projectPageSettings },
            },
            projects: data.projects,
            tasks: allTasks,
            busy: model.busy || project.archived,
            error: "",
            projectSettingsOpen: model.projectSettingsOpen,
            toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
            changeField: (name, value) => Message.ChangedProjectPageField({ id, name, value }),
            submit: (fields) => Message.SaveProjectSettings({ id, fields }),
            requestDelete: undefined,
          }), taskResult._tag === "Success" ? undefined : panel(
            h, "Tasks", taskError
              ? loading("project-tasks", "Loading tasks…", taskError)
              : recordListSkeleton(h, { label: "Loading tasks…", variant: "task" }),
            { icon: ListTodo },
          ));
        },
        week: () => WeekView(h, weekDay, model.now, opts),
        day: () => DayView(h, day, model.now, opts),
        calendar: () => CalendarView(h, month, today, opts),
        notes: () => NotesView(h, {
          props: {},
          onEmit: { Open: ({ id }) => Message.OpenNote({ id }) },
        }),
        note: ({ params: { id } }) => {
          return h.div.class("relative grid min-w-0 gap-2", note && "[--planner-name-action-inset:4rem]").children(
            NoteEditor(h, {
              key: id,
              props: {
                id: noteId,
                busy: model.busy,
                draft: noteDraft ?? {},
              },
              onEmit: {
                Save: ({ fields }) => opts.act(Action.Save({ editor: { kind: "note", id: null, fields } })),
                Changed: ({ fields }) => noteId === null ? undefined : Message.ChangedNote({ id: noteId, fields }),
              },
            }),
            noteId !== null && noteAutosaveFeedback(noteId),
            h.div.class("absolute end-0 top-1").children(
              editorPageActions(h, {
                item: "note",
                busy: model.busy,
                remove: note ? opts.remove({ kind: "note", id: note.id }) : undefined,
                autosave: note ? autosaveIndicator("note", note.id) : undefined,
              }),
            ),
          );
        },
        task: ({ params: { id } }) => {
           const actions = editorPageActions(h, {
             item: "task",
            busy: model.busy,
            remove: pageTask ? opts.remove({ kind: "task", id: pageTask.id }) : undefined,
             autosave: pageTask ? autosaveIndicator("task", id) : undefined,
             timer: pageTask ? editorTimer("task", id, pageTask.title) : undefined,
          });
          if (!pageTask) {
            return h.div.class("flex items-start justify-between gap-4").children(
              taskError
                ? h.div.class("flex flex-wrap items-center gap-3").children(
                    h.p.attr("role", "alert").children(taskError.message),
                    Button(h, { onPress: taskError.retry }).children("Try again"),
                  )
                : h.p.attr("role", "status").children(taskResult._tag === "Success" ? "Task not found." : "Loading task…"),
              actions,
            );
          }
          const task = taskEditor(pageTask);
          const fields = { ...task.fields, ...taskDraft };
          const changeField = (name: string, value: string) => Message.ChangedTaskPageField({ id, name, value });
          return h.section.key(id)
            .class("grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]")
            .attrs({ role: "form", "aria-label": "Edit task form" })
            .children(
              h.div.class("grid min-w-0 gap-3 [--planner-markdown-height:50dvh]").children(
                markdownEditorFields(h, { kind: "task", recordId: id, fields, busy: model.busy, changeField, nameActions: actions }),
              ),
              h.aside
                .class("grid min-w-0 gap-3 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0")
                .attr("aria-labelledby", "task-properties-heading")
                .children(
                  h.h2.id("task-properties-heading").class("text-sm font-semibold").children("Properties"),
                  taskProperties(h, {
                    ...opts,
                    editor: { ...task, fields },
                    projects: data.projects.filter((project) => !project.archived || project.id === fields.projectId),
                    changeField,
                    }, false, timeline._tag === "Success" ? undefined
                      : loading("task-projects", "Loading projects…", timelineError)),
                ),
            );
        },
        workouts: (route) =>
          StatsView(
             h, data.overview, route.search, patch, opts, model.timeZone,
             hasWorkoutTabs ? notices : undefined,
          ),
        assets: (route) => h.div.children(
          AssetsView(h),
          route.search.upload === "1" && AssetUploadDialog(h, Message.CloseAssetUpload()),
        ),
        budgets: () => null,
        budgetImport: () => null,
      });
    const edgeToEdge = view === "week" || view === "calendar";
    const confirmation = AlertDialog(h, {
      key: "delete-confirmation",
      props: { open: confirming && !model.confirmationClosing },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => Message.CloseConfirmation(),
        Settled: ({ open }) => open ? undefined : Message.ConfirmationExited(),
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
                  variant: timerPrompt?._tag === "Limit" ? "default" : "destructive",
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
    });
    return SidebarLayout(h, {
      props: {
        currentPath: PlannerRoute.print(model.route),
        contentClassName:
           "grid w-full min-w-0 content-start gap-4 p-(--planner-gutter) [--planner-gutter:clamp(1rem,3vw,2.25rem)]" +
           (edgeToEdge ? " pb-0" : "") +
            (edgeToEdge || view === "budgets" || hasWorkoutTabs ? " pt-0" : ""),
         classes: { toolbar: "planner-toolbar flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1" },
        groups: sidebarGroups,
      },
      slots: {
         sidebarHeader: sidebarBrand(h),
         sidebarFooter: h.div.class("flex justify-end").children(ThemeSwitcher(h, {
           props: { value: model.theme, className: "size-8" },
           onEmit: { ThemeChanged: ({ value }) => Message.ChangedTheme({ theme: value }) },
         })),
         headerActions: [
           h.div.class("flex min-w-0 flex-[1_1_10rem] items-center gap-2").children(
             pageHeader.parent ? Breadcrumb(h, { class: "min-w-0" }).children(
                BreadcrumbList(h, { class: "flex-nowrap gap-1 text-sm sm:gap-1.5 sm:text-base" }).children(
                 BreadcrumbItem(h, { class: "shrink-0" }).children(
                   BreadcrumbLink(h, { href: pageHeader.parent.href }).children(pageHeader.parent.label),
                 ),
                 BreadcrumbSeparator(h),
                 BreadcrumbItem(h, { class: "min-w-0 gap-2" }).children(
                   project && h.span.class("shrink-0 text-muted-foreground").attr("aria-hidden", "true")
                     .children(LucideIconView(h, project.icon)),
                   heading,
                 ),
               ),
              ) : heading,
              period?.badge && h.span.class("hidden shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground lg:inline")
               .children(period.badge),
             period?.navigation,
           ),
           h.div
           .class("ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2")
          .onMount(ApplyTheme({ theme: model.theme }))
           .children(
             statementAction && Button(h, {
               variant: "outline", size: "icon-sm",
               props: { disabled: model.budgetBusy },
               onPress: Message.CreateBudget({ kind: "statement" }),
             }).attrs({ "aria-haspopup": "dialog", "aria-label": statementAction, title: statementAction })
               .children(FolderOpen(h)),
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
               projectId: project && !project.archived ? project.id : undefined,
               budgetAction: (kind) => Message.CreateBudget({ kind }),
               assetUploadHref: PlannerRoute.assets.href({ search: { upload: "1" } }),
             }),
           ),
         ],
         content: [
            Object.keys(model.autosaves).length > 0 && h.span.attr("hidden", "").onMount(WarnBeforeLeaving({})),
            view !== "budgets" && !hasWorkoutTabs && notices,
           BudgetImportView(h, {
             key: "budget-flow",
             props: {
               search: budgetPage ? model.route.search : null,
               currentMonth: today.slice(0, 7),
               review: view === "budgetImport",
                create: model.budgetCreate,
              },
              slots: { notices: view === "budgets" ? notices : undefined },
               onEmit: {
                 Imported: ({ notice }) => Message.BudgetImported({ notice }),
                 BusyChanged: ({ busy }) => Message.BudgetBusyChanged({ busy }),
               },
           }),
               view === "dashboard" || view === "tasks" || view === "projects" || view === "assets" || view === "task" || view === "project" || notesPage || budgetPage ? page()
             : !ready ? loading("planner", "Loading…", loadError)
              : edgeToEdge ? h.div.class("-mx-(--planner-gutter) min-w-0").children(page())
             : page(),
           modal(h, {
              // Keep the parent mounted until its nested dialog finishes exiting.
              open: editor !== null && (!model.editorClosing || model.confirmationInEditor || model.workoutImport !== null),
              nestedDialogs: [
                model.confirmationInEditor && confirmation,
                model.workoutImport !== null && modal(h, {
                  key: "workout-import",
                  title: "Import Apple Health",
                  open: model.workoutImport === "open",
                  close: Message.ToggleWorkoutImport({ open: false }),
                  exited: Message.WorkoutImportExited(),
                  busy: model.workoutImportBusy,
                  body: () => WorkoutsImport(h, {
                    props: {},
                    onEmit: {
                      Back: () => Message.ToggleWorkoutImport({ open: false }),
                      Imported: () => Message.Saved({ notice: "Workouts imported." }),
                      BusyChanged: ({ busy }) => Message.WorkoutImportBusy({ busy }),
                    },
                  }),
                }),
              ],
              title: editor
              ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}`
              : "",
             close: Message.CloseEditor(),
             exited: Message.EditorExited(),
             busy: model.busy || model.workoutImportBusy,
             size: markdownEditor ? "lg" : undefined,
             hideTitle: markdownEditor,
                 expand: editor?.id && (editor.kind === "note" || editor.kind === "task" || (editor.kind === "project" && projectId !== editor.id))
                   ? Message.ExpandEditor({ kind: editor.kind, id: editor.id }) : undefined,
                  remove: markdownEditor && deletableEditor
                   ? Message.DeleteRequested({ target: deletableEditor }) : undefined,
                  removeLabel: editor ? `Delete ${names[editor.kind]}` : undefined,
                  timer: modalTimer,
                  autosave: editor && markdownEditor && editor.id !== null
                    ? autosaveIndicator(editor.kind, editor.id) : undefined,
                 body: () => !editor ? null : h.div.class("contents").children(
                   modalNoteId !== null && h.div.class("grid gap-3").children(
                     NoteEditor(h, {
                       key: modalNoteId,
                       props: {
                         id: modalNoteId,
                         busy: model.busy,
                         draft: model.autosaves[recordKey("note", modalNoteId)]?.fields ?? {},
                       },
                       onEmit: (event) => event._tag === "Changed"
                         ? Message.ChangedNote({ id: modalNoteId, fields: event.fields }) : undefined,
                     }),
                     noteAutosaveFeedback(modalNoteId),
                   ),
                   modalNoteId === null && (editor.kind === "note"
                ? newNoteForm(h, {
                    fields: editor.fields,
                    busy: model.busy,
                    error: model.error,
                    changeField: (name, value) => Message.ChangedEditorField({ name, value }),
                    submit: (fields) => opts.act(Action.Save({ editor: { ...editor, fields } })),
                  })
                 : h.div.class("grid gap-3").children(
                    editor.kind === "workout" && editor.id === null && Button(h, {
                      variant: "outline",
                      props: { disabled: model.busy },
                      onPress: Message.ToggleWorkoutImport({ open: true }),
                    }).class("justify-self-start").children(Download(h), "Import Apple Health"),
                    editorForm(h, {
                      editor: { ...editor, kind: editor.kind },
                      timeZone: model.timeZone,
                      tasks: allTasks,
                      projects: data.projects.filter(
                        (project) =>
                          !project.archived ||
                          (editor.id !== null &&
                             ((editor.kind === "block" && blockReferenceValue("project", project.id) === editor.fields.reference) ||
                              (editor.kind === "task" && project.id === editor.fields.projectId))),
                       ),
                       busy: model.busy,
                      error: confirming || editor.kind === "task" ? "" : model.error,
                      projectSettingsOpen: model.projectSettingsOpen,
                      toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
                      openMenu: model.openMenu,
                      menuOpened: opts.menuOpened,
                      menuClosed: opts.menuClosed,
                      changeField: (name, value) =>
                        Message.ChangedEditorField({ name, value }),
                       submit: (fields) =>
                         editor.kind === "project" && editor.id !== null
                            ? Message.SaveProjectSettings({ id: editor.id, fields })
                           : opts.act(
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
                       requestDelete: deletableEditor && !markdownEditor
                         ? Message.DeleteRequested({ target: deletableEditor })
                         : undefined,
                       saveFeedback: editor.kind === "task" && !confirming && model.error
                         ? editorSaveError("sync:task-dialog", editor.id === null ? "Task not saved" : "Timer not changed", model.error)
                        : undefined,
                     }),
                   )),
                 ),
          }),
           !model.confirmationInEditor && confirmation,
        ],
      },
    });
  },
});
