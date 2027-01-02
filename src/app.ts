import { ProjectSettings } from "@/services/projects/client/project-settings";
import { richTextFromString } from "@krak-stack/registry/rich-text/model";
import { encodeDescription, emptyDescription } from "@/lib/description";
import { BudgetIntake } from "@/services/budgets/client/intake";
import { Command, Component, Router, Subscription } from "effect/ui";
import { Clock, Schema, Stream } from "effect";
import { HtmlSubscription } from "effect/ui/html";
import { Reference, referenceEvent } from "@/components/editor/reference";
import { SidebarLayout } from "@krak-stack/registry/sidebar-layout/html";
import { ThemeSwitcher } from "@krak-stack/registry/theme-switcher/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { commandPalette, newRecordEditor, plannerShortcuts } from "@/components/command-palette";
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
import { insertReference, recordUpdates } from "@/components/editor/record-actions";
import { pageData } from "@/components/page-data";
import { editorFeedback } from "@/components/editor/feedback";
import { editorDialogs } from "@/components/editor/dialogs";
import { headerActions } from "@/components/header";
import { taskPage } from "@/routes/tasks/page";
import { projectPage } from "@/routes/projects/page";
import { dashboardPage } from "@/routes/dashboard/page";
import { TasksView } from "@/services/tasks/client/components/view";
import { ProjectsView } from "@/services/projects/client/components/projects";
import { notePage } from "@/routes/notes/page";
import { assetsPage } from "@/routes/assets/page";
import { budgetUpdates } from "@/services/budgets/client/update";
import { noteUpdates } from "@/services/notes/client/update";
import { projectSettingsOnRoute, projectUpdates } from "@/services/projects/client/project-update";

const Planner = AppDef.make({
  init: ({ props }) => ({
    route: props.route,
    editor: null,
    editorParents: [],
    textTask: null,
    taskSource: null,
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
    palette: null,
    theme: props.theme ?? "system",
  }),
  subscriptions: ({ model }) => [
    Router.subscription(PlannerRoute, model.route, (route) => Message.Routed({ route })),
    plannerShortcuts(model),
    HtmlSubscription.onCustomEvent(referenceEvent, ({ detail }) =>
      Schema.is(Reference)(detail) ? Message.OpenReference({ reference: detail }) : undefined),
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
        editorParents: [],
        textTask: null,
        taskSource: null,
        editorClosing: $.model.editor !== null,
        confirmationClosing: !!($.model.deleteTarget || $.model.timerPrompt),
        error: "",
        recordError: "",
        openMenu: null,
        palette: null,
      })
        .send(ProjectSettings, projectSettingsOnRoute(route, $.model)),
    OpenPalette: ($, { day }) => $.evolve({ openMenu: null, palette: day ? { day, query: "" } : { query: "" } }),
    SearchPalette: ($, { query }) =>
      $.model.palette ? $.evolve({ palette: { ...$.model.palette, query } }) : $.model,
    ClosePalette: ($) => $.evolve({ palette: null }),
    Navigate: ($, { route }) => {
      // The instrumented browser router deliberately excludes Assets.
      const next = $.evolve({
        palette: null,
        taskPageOrigin: route._tag === "task" ? { id: route.params.id, route: $.model.route } : $.model.taskPageOrigin,
      });
      if (route._tag === "assets" && $.model.route._tag !== "assets")
        return next.run(Router.Load.make({ href: PlannerRoute.print(route) }).pipe(Command.asNoop));
      return next.run(Router.push(PlannerRoute, route).pipe(Command.asNoop));
    },
    NewRecord: ($, { kind }) => {
      const { timeline, tasks } = $.queries;
      const editor = newRecordEditor(
        $.model, kind,
        timeline._tag === "Success" ? timeline.value.projects : [],
        tasks._tag === "Success" ? tasks.value : [],
      );
      return editor
        ? editorUpdates.Edit($, Message.Edit({ editor }))
        : $.evolve({ palette: { query: "time block" } });
    },
    PickReference: ($, { reference }) => {
      const token = $.model.palette?.token;
      return token ? $.evolve({ palette: null }).run(insertReference(token, reference)) : $.model;
    },
    ReferenceFailed: ($) => $.evolve({ recordError: "Could not insert the reference. The source text may have changed." }),
    ReferenceRequested: ($, { text, token, projectId }) => {
      if ($.model.busy || $.model.palette) return $.model;
      if (text === null) return $.evolve({ palette: { query: "", token }, openMenu: null });
      if ($.model.textTask || !text.trim()) return $.model;
      const timeline = $.queries.timeline;
      const project = timeline._tag === "Success"
        ? timeline.value.projects.find((p) => p.id === projectId && !p.archived) : undefined;
      const fields = {
        title: text.trim().slice(0, 200),
        notes: text.length > 200 ? encodeDescription(richTextFromString(text)) : emptyDescription,
        projectId: project?.id ?? "",
        date: "",
      };
      // Leave a dialog's unsaved form and live Tiptap instance mounted underneath.
      if ($.model.editor && !$.model.editorClosing)
        return $.evolve({ textTask: fields, taskSource: token, openMenu: null, error: "" });
      return editorUpdates.Edit($, Message.Edit({ editor: { kind: "task", id: null, fields }, taskSource: token }));
    },
    ChangedTextTaskField: ($, { name, value }) => $.model.textTask && !$.model.busy
      ? $.evolve({ textTask: { ...$.model.textTask, [name]: value } }) : $.model,
    CloseTextTask: ($) => $.model.busy ? $.model : $.evolve({ textTask: null, taskSource: null, openMenu: null, error: "" }),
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
          model.palette && (!model.palette.token || !model.editor) && commandPalette(h, model.palette, state),
          ...editorDialogs(h, model, state, feedback),
        ],
      },
    });
  },
});

export const App = Component.provide(Planner, [ProjectSettings, BudgetIntake]);
