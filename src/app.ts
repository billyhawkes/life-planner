import { ProjectSettings } from "@/services/timeline/client/project-settings";
import { BudgetIntake } from "@/services/budgets/client/intake";
import { Component, Router, Subscription } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Clock, Stream } from "effect";
import { SidebarLayout } from "@krak-stack/registry/sidebar-layout/html";
import { ThemeSwitcher } from "@krak-stack/registry/theme-switcher/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { headerCreateMenuKey } from "@/components/create-menu";
import { plannerDate } from "@/lib/planner-date";
import { RetryTimeline } from "@/services/timeline/client";
import { RetryTasks } from "@/services/tasks/client";
import { RetryNotes } from "@/services/notes/client";
import { RetryHabits } from "@/services/habits/client";
import { RefreshWorkouts } from "@/services/workouts/client";
import { PlannerRoute } from "@/router";
import { CalendarView } from "@/routes/calendar/view";
import { budgetFlow } from "@/routes/budgets/page";
import { DayView } from "@/routes/day/view";
import { NotesView } from "@/services/notes/client/components/view";
import { WorkoutsPage } from "@/routes/workouts/page";
import { WeekView } from "@/routes/week/view";
import { habitScheduleFor, timelineScope } from "@/lib/planner-data";
import { editorUpdates } from "@/components/editor/update";
import { assetUpdates } from "@/services/assets/client/update";
import { sidebarBrand, sidebarGroups } from "@/components/sidebar";
import { WarnBeforeLeaving, autosaveUpdates } from "@/components/editor/autosave";
import { AppDef, Message } from "./planner-model";
import { recordUpdates } from "@/components/editor/record-actions";
import { pageData } from "@/components/page-data";
import { editorFeedback } from "@/components/editor/feedback";
import { editorDialogs } from "@/components/editor/dialogs";
import { headerActions } from "@/components/header";
import { taskPage } from "@/routes/tasks/page";
import { projectPage } from "@/routes/projects/page";
import { dashboardPage } from "@/routes/dashboard/page";
import { TasksView } from "@/services/tasks/client/components/view";
import { ProjectsView } from "@/services/timeline/client/components/projects";
import { notePage } from "@/routes/notes/page";
import { assetsPage } from "@/routes/assets/page";
import { budgetUpdates } from "@/services/budgets/client/update";
import { noteUpdates } from "@/services/notes/client/update";
import { projectSettingsOnRoute, projectUpdates } from "@/services/timeline/client/project-update";

const Planner = AppDef.make({
  init: ({ props }) => ({
    route: props.route,
    editor: null,
    editorClosing: false,
    taskPageOrigin: null,
    autosaves: {},
    autosaveRevision: 0,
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
    Routed: ($, { route }) =>
      $.evolve({
        route,
        editorClosing: $.model.editor !== null,
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        recordError: "",
        openMenu: null,
      })
        .send(ProjectSettings, projectSettingsOnRoute(route, $.model)),
    ...editorUpdates,
    ...assetUpdates,
    ...noteUpdates,
    ...budgetUpdates,
    ...projectUpdates,
    ...autosaveUpdates,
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
          budgetFlow(h, model.route, today, notices),
          edgeToEdge && ready ? h.div.class("-mx-(--planner-gutter) min-w-0").children(page) : page,
          ...editorDialogs(h, model, state, feedback),
        ],
      },
    });
  },
});

export const App = Component.provide(Planner, [ProjectSettings, BudgetIntake]);
