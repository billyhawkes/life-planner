import { Command, Router, Subscription } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Clock, Stream } from "effect";
import { SidebarLayout } from "@krak-stack/registry/sidebar-layout/html";
import { ThemeSwitcher } from "@krak-stack/registry/theme-switcher/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { headerCreateMenuKey } from "@/components/records";
import { plannerDate } from "@/lib/planner-date";
import { RetryTimeline } from "@/services/timeline/client";
import { RetryTasks } from "@/services/tasks/client";
import { RetryNotes } from "@/services/notes/client";
import { RetryHabits } from "@/services/habits/client";
import { RefreshWorkouts } from "@/services/workouts/client";
import { PlannerRoute } from "@/router";
import { CalendarView } from "@/routes/calendar/view";
import { BudgetImportView } from "@/routes/budgets/import-view";
import { DayView } from "@/routes/day/view";
import { NotesView } from "@/routes/notes/view";
import { WorkoutsPage } from "@/routes/workouts/page";
import { WeekView } from "@/routes/week/view";
import { habitScheduleFor, timelineScope } from "./view-data";
import { recordKey } from "./editor-state";
import { sidebarBrand, sidebarGroups } from "./sidebar";
import { isProjectDetail, WarnBeforeLeaving } from "./autosave";
import { AppDef, Message } from "./model";
import { autosaveUpdates } from "./autosave-update";
import { recordUpdates } from "./record-actions";
import { pageData } from "./page-data";
import { editorFeedback } from "./editor-feedback";
import { editorDialogs } from "./dialogs";
import { headerActions } from "./header";
import { dashboardPage } from "@/routes/dashboard/page";
import { TasksView, taskPage } from "@/routes/tasks/view";
import { ProjectsView, projectPage } from "@/routes/projects/page";
import { notePage } from "@/routes/notes/page";
import { assetsPage } from "@/routes/assets/view";
import { budgetUpdates } from "@/routes/budgets/update";
import { noteUpdates } from "@/routes/notes/update";
import { projectUpdates } from "@/routes/projects/update";
import { workoutUpdates } from "@/routes/workouts/update";

export const App = AppDef.make({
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
    Router.subscription(PlannerRoute, model.route, (route) => Message.Routed({ route })),
    HtmlSubscription.shortcuts(
      model.busy
        ? []
        : [
            {
              key: "k",
              mod: true,
              shift: false,
              message: Message.RequestedOpenPlannerMenu({ key: headerCreateMenuKey }),
            },
          ],
    ),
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
      const projectEditor =
        route._tag === "project" && editor?.kind === "project" && editor.id === route.params.id && !editorClosing
          ? editor
          : null;
      return $.evolve({
        route,
        projectSettingsOpen: projectEditor !== null && projectSettingsOpen,
        projectPageSettings:
          projectEditor === null
            ? {}
            : Object.fromEntries(Object.entries(projectEditor.fields).filter(([name]) => !isProjectDetail(name))),
        editorClosing: editor !== null,
        workoutImport: $.model.workoutImport === null ? null : "closing",
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        recordError: "",
        openMenu: null,
      });
    },
    Edit: ($, { editor }) => {
      if ($.model.busy || (editor.id !== null && $.model.pendingRecords.includes(recordKey(editor.kind, editor.id))))
        return $.model;
      return $.evolve({
        editor:
          editor.id === null
            ? editor
            : {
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
    OpenRecordPage: ($, { kind, id }) => {
      const params = { id };
      return kind === "project"
        ? $.run(Router.push(PlannerRoute, PlannerRoute.project({ params })).pipe(Command.asNoop))
        : $.evolve({ taskPageOrigin: { id, route: $.model.route } }).run(
            Router.push(PlannerRoute, PlannerRoute.task({ params })).pipe(Command.asNoop),
          );
    },
    CloseAssetUpload: ($) =>
      $.model.route._tag === "assets"
        ? $.run(Router.replace(PlannerRoute, PlannerRoute.assets()).pipe(Command.asNoop))
        : $.model,
    ...noteUpdates,
    ...budgetUpdates,
    ...workoutUpdates,
    ...projectUpdates,
    ...autosaveUpdates,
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
    ...recordUpdates,
    Tick: ($, { now }) => $.evolve({ now }),
    ChangedTheme: ($, { theme }) => $.evolve({ theme }),
    RequestedOpenPlannerMenu: ($, { key }) => $.evolve({ openMenu: key }),
    RequestedClosePlannerMenu: ($, { key }) => ($.model.openMenu === key ? $.evolve({ openMenu: null }) : $.model),
  },
  view: (h, model) => {
    const state = pageData(h, model);
    const feedback = editorFeedback(h, model, state);
    const { opts, today, day, weekDay, month, ready, loading, loadError } = state;
    const view = model.route._tag;
    const confirming = model.deleteTarget !== null || model.timerPrompt !== null;
    const budgetPage = view === "budgets" || view === "budgetImport";
    const hasWorkoutTabs = view === "workouts";
    const notices = h.div
      .class("contents")
      .children(
        model.notice && h.p.attr("role", "status").children(model.notice),
        model.recordError &&
          Alert(h, { variant: "destructive" })
            .attr("role", "alert")
            .children(AlertTitle(h).children(model.recordError)),
        model.error &&
          !model.editor &&
          !confirming &&
          Alert(h, { variant: "destructive" }).attr("role", "alert").children(AlertTitle(h).children(model.error)),
      );
    const pending = () => loading("planner", "Loading…", loadError);
    const page = PlannerRoute.match(model.route, {
      dashboard: () => dashboardPage(h, model.now, state),
      tasks: () => TasksView(h, {
        props: {},
        onEmit: { Open: ({ id }) => Message.OpenRecordPage({ kind: "task", id }) },
      }),
      task: ({ params }) => taskPage(h, params.id, state, feedback),
      projects: () => ProjectsView(h, {
        props: {},
        onEmit: { Open: ({ id }) => Message.OpenRecordPage({ kind: "project", id }) },
      }),
      project: ({ params }) => projectPage(h, params.id, model, state, feedback),
      note: ({ params }) => notePage(h, params.id, state, feedback),
      assets: ({ search }) => assetsPage(h, search.upload === "1"),
      week: () => (ready ? WeekView(h, weekDay, model.now, opts) : pending()),
      day: () => (ready ? DayView(h, day, model.now, opts) : pending()),
      calendar: () => (ready ? CalendarView(h, month, today, opts) : pending()),
      notes: () =>
        NotesView(h, {
          props: {},
          onEmit: { Open: ({ id }) => Message.OpenNote({ id }) },
        }),
      workouts: (route) => WorkoutsPage(h, {
        props: { route, today, timeZone: model.timeZone },
        slots: { notices },
      }),
      budgets: () => null,
      budgetImport: () => null,
    });
    const edgeToEdge = view === "week" || view === "calendar";
    return SidebarLayout(h, {
      props: {
        currentPath: PlannerRoute.print(model.route),
        contentClassName:
          "grid w-full min-w-0 content-start gap-4 p-(--planner-gutter) [--planner-gutter:clamp(1rem,3vw,2.25rem)]" +
          (edgeToEdge ? " pb-0" : "") +
          (edgeToEdge || view === "budgets" || hasWorkoutTabs ? " pt-0" : ""),
        classes: {
          toolbar: "planner-toolbar flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1",
        },
        groups: sidebarGroups,
      },
      slots: {
        sidebarHeader: sidebarBrand(h),
        sidebarFooter: h.div.class("flex justify-end").children(
          ThemeSwitcher(h, {
            props: { value: model.theme, className: "size-8" },
            onEmit: { ThemeChanged: ({ value }) => Message.ChangedTheme({ theme: value }) },
          }),
        ),
        headerActions: headerActions(h, model, state),
        content: [
          Object.keys(model.autosaves).length > 0 && h.span.attr("hidden", "").onMount(WarnBeforeLeaving({})),
          view !== "budgets" && !hasWorkoutTabs && notices,
          // Keep the import flow mounted while the user navigates between pages.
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
          edgeToEdge && ready ? h.div.class("-mx-(--planner-gutter) min-w-0").children(page) : page,
          ...editorDialogs(h, model, state, feedback),
        ],
      },
    });
  },
});
