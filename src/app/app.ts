import { Command, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { AlertDialog } from "effect/ui/kit";
import { Clock, Schema, Stream } from "effect";
import { AppBrand } from "@krak-stack/registry/app-brand/html";
import { Loading } from "@krak-stack/registry/loading/html";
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
import { Button, type ButtonVariant } from "@/components/effectcn/button";
import { editorForm, modal, names } from "@/components/editor";
import { CreateMenu } from "@/components/records";
import { plannerDate } from "@/lib/planner-date";
import { blockFormInstants } from "@/services/timeline/client";
import { PlannerSnapshot } from "@/planner-snapshot";
import { PlannerRoute } from "@/router";
import { CalendarView } from "@/routes/calendar/view";
import { DashboardView } from "@/routes/dashboard/view";
import { MenuView } from "@/routes/menu/view";
import { StatsSearch } from "@/routes/stats/route";
import { StatsView } from "@/routes/stats/view";
import { TodayView } from "@/routes/today/view";
import { WeekView } from "@/routes/week/view";
import { MutatePlanner } from "./commands";
import { LoadPlanner, RetryPlanner, queryFiltersFor } from "./queries";
import { Action, DeleteTarget, Editor, deleteTargetFor } from "./editor-state";
import { ApplyTheme, PlannerTheme } from "./theme";

const Message = UiSchema.TaggedEnum({
  RequestedRetry: {},
  Routed: { route: PlannerRoute },
  ChangedStatsFilter: {
    search: StatsSearch,
  },
  Edit: { editor: Editor },
  ChangedEditorField: { name: Schema.String, value: Schema.String },
  Closed: {},
  Acted: { action: Action },
  Confirmed: {},
  DeleteRequested: { target: DeleteTarget },
  Saved: { notice: Schema.String },
  SaveFailed: { message: Schema.String },
  Tick: { now: Schema.Number },
  ChangedTheme: { theme: PlannerTheme },
  RequestedOpenPlannerMenu: { key: Schema.String },
  RequestedClosePlannerMenu: { key: Schema.String },
});

const labels = {
  dashboard: "Dashboard",
  today: "Today",
  week: "This Week",
  calendar: "Calendar",
  stats: "Stats",
  menu: "Menu",
};
const links = [
  PlannerRoute.dashboard(),
  PlannerRoute.today(),
  PlannerRoute.week(),
  PlannerRoute.calendar(),
  PlannerRoute.stats(),
  PlannerRoute.menu(),
];
const icons = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  today:
    "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  week: "M3 4h18v16H3zM3 9h18m-12 0v11m6-11v11",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18m-14 5h2m6 0h2",
  stats: "M3 3v18h18M7 16v-4m5 4V7m5 9v-6",
  menu: "M4 6h16M4 12h16M4 18h16",
};
const icon = <Msg>(h: Html.H<Msg>, name: keyof typeof icons) =>
  h.svg
    .attrs({
      class: "size-4 shrink-0",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .children(h.path.attr("d", icons[name]));

const descriptions = {
  dashboard: "Manage your inbox, personal goals, and time targets.",
  today: "See what’s planned and track how you spend your day.",
  week: "Plan workouts, tasks, and habits across the week.",
  calendar: "Browse your plans and activity by date.",
  stats: "See how your training is trending.",
  menu: "Import and manage your workout data.",
};
const empty: PlannerSnapshot = {
  days: [],
  tasks: [],
  goals: [],
  labels: [],
  blocks: [],
  overview: null,
};

const button = <Msg>(
  h: Html.H<Msg>,
  title: string,
  message: Msg,
  disabled = false,
  variant: ButtonVariant = "default",
) =>
  Button(h, { variant, props: { disabled }, onPress: message }).children(title);

const mutate = (action: Action) =>
  MutatePlanner.make({ action }).pipe(
    Command.match({
      onSuccess: (notice) => Message.Saved({ notice }),
      onFailure: ({ message }) => Message.SaveFailed({ message }),
    }),
  );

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
    deleteTarget: Schema.NullOr(DeleteTarget),
    busy: Schema.Boolean,
    error: Schema.String,
    notice: Schema.String,
    now: Schema.Number,
    timeZone: Schema.String,
    openMenu: Schema.NullOr(Schema.String),
    theme: PlannerTheme,
  }).annotate({ identifier: "LifePlannerModel" }),
  message: Message,
  queries: {
    planner: {
      query: LoadPlanner,
      dropPrevious: true,
      restore: false,
      args: ({ model }) =>
        queryFiltersFor(model.route, plannerDate(model.now, model.timeZone)),
    },
  },
}).make({
  init: ({ props }) => ({
    route: props.route,
    editor: null,
    deleteTarget: null,
    busy: false,
    error: "",
    notice: "",
    now: props.now,
    timeZone: props.timeZone,
    openMenu: null,
    theme: props.theme ?? "system",
  }),
  subscriptions: ({ model }) => [
    Router.subscription(PlannerRoute, model.route, (route) =>
      Message.Routed({ route }),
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
    RequestedRetry: ($) =>
      $.run(
        RetryPlanner.make(
          queryFiltersFor(
            $.model.route,
            plannerDate($.model.now, $.model.timeZone),
          ),
        ),
      ),
    Routed: ($, { route }) =>
      $.evolve({
        route,
        editor: null,
        deleteTarget: null,
        error: "",
        openMenu: null,
      }),
    ChangedStatsFilter: ($, { search }) =>
      $.model.route._tag === "stats"
        ? $.run(
            Router.patchSearch(PlannerRoute, $.model.route, search, {
              history: "push",
            }).pipe(Command.asNoop),
          )
        : $.model,
    Edit: ($, { editor }) =>
      $.model.busy
        ? $.model
        : $.evolve({ editor, openMenu: null, error: "", notice: "" }),
    ChangedEditorField: ($, { name, value }) =>
      $.model.editor && !$.model.busy
        ? $.evolve({
            editor: {
              ...$.model.editor,
              fields: { ...$.model.editor.fields, [name]: value },
            },
          })
        : $.model,
    Closed: ($) =>
      $.model.busy
        ? $.model
        : $.evolve({
            deleteTarget: null,
            editor: $.model.deleteTarget ? $.model.editor : null,
            openMenu: null,
            error: "",
          }),
    Acted: ($, { action }) =>
      $.model.busy
        ? $.model
        : $.evolve({
            busy: true,
            openMenu: null,
            error: "",
            notice: "",
          }).run(mutate(action)),
    DeleteRequested: ($, { target }) =>
      $.model.busy
        ? $.model
        : $.evolve({ deleteTarget: target, openMenu: null, error: "" }),
    Confirmed: ($) => {
      const target = $.model.deleteTarget;
      if ($.model.busy || !target) return $.model;
      return $.evolve({ busy: true, error: "" }).run(
        mutate(Action.Delete(target)),
      );
    },
    Saved: ($, { notice }) =>
      $.evolve({
        busy: false,
        editor: null,
        deleteTarget: null,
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
    const filter = queryFiltersFor(model.route, today);
    const day = filter.day || today;
    const result = h.queries.planner;
    const data = result._tag === "Success" ? result.value : empty;
    const opts = {
      data,
      timeZone: model.timeZone,
      busy: model.busy,
      edit: (editor: Editor) => Message.Edit({ editor }),
      remove: (target: DeleteTarget) => Message.DeleteRequested({ target }),
      act: (action: Action) => Message.Acted({ action }),
      openMenu: model.openMenu,
      menuOpened: (key: string) => Message.RequestedOpenPlannerMenu({ key }),
      menuClosed: (key: string) => Message.RequestedClosePlannerMenu({ key }),
    };
    const patch = (search: typeof StatsSearch.Type) =>
      Message.ChangedStatsFilter({ search });
    const session = data.blocks.find((block) => block.endTime === null);
    const elapsed = session
      ? Math.max(
          0,
          Math.floor((model.now - Date.parse(session.startTime)) / 1000),
        )
      : 0;
    const weekDay = filter.week || today;
    const weekSelectedDay =
      model.route._tag === "week" ? (model.route.search.week ?? today) : today;
    const createDay =
      view === "week"
        ? weekSelectedDay
        : view === "calendar" && filter.month && !today.startsWith(filter.month)
          ? `${filter.month}-01`
          : day;
    const page = () =>
      PlannerRoute.match(model.route, {
        dashboard: () => DashboardView(h, day, model.now, opts),
        week: () => WeekView(h, weekDay, weekSelectedDay, model.now, opts),
        today: () => TodayView(h, day, model.now, opts),
        calendar: (route) =>
          CalendarView(h, filter.month, today, opts, route.search),
        stats: (route) =>
          StatsView(h, data.overview, route.search, patch, {
            open: model.openMenu === "stats-range",
            opened: opts.menuOpened("stats-range"),
            closed: opts.menuClosed("stats-range"),
          }),
        menu: () =>
          MenuView(h, {
            busy: model.busy,
            onImport: (file) => opts.act(Action.Import({ file })),
          }),
      });
    return SidebarLayout(h, {
      props: {
        currentPath: PlannerRoute.print(model.route),
        contentClassName: "planner-content",
        groups: [
          {
            label: "Planner views",
            items: links.map((route) => ({
              label: labels[route._tag],
              href: PlannerRoute.print(route),
              exact: true,
              icon: (builder) => icon(builder, route._tag),
            })),
          },
        ],
      },
      slots: {
        sidebarHeader: h.a
          .attrs({
            href: PlannerRoute.dashboard.href(),
            "aria-label": "Life Planner",
          })
          .children(
            AppBrand(h, {
              props: {
                label: "Life Planner",
                subtitle: "Workspace",
                variant: "sidebar",
                imageSrc: "/icon.svg",
              },
            }),
          ),
        headerActions: h.div
          .class("flex items-center gap-2")
          .onMount(ApplyTheme({ theme: model.theme }))
          .children(
            result._tag === "Success" &&
              view !== "menu" &&
              view !== "stats" &&
              CreateMenu(h, opts, createDay, {
                dashboard: view === "dashboard",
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
          SidebarPageHeader(h, {
            props: { title: labels[view], description: descriptions[view] },
            slots: {
              actions: [
                session &&
                  button(
                    h,
                    `Stop timer · ${Math.floor(elapsed / 3600)}:${String(Math.floor(elapsed / 60) % 60).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`,
                    opts.act(Action.Stop({ id: session.id })),
                    model.busy,
                    "outline",
                  ),
              ],
            },
          }),
          model.notice && h.p.attr("role", "status").children(model.notice),
          model.error &&
            !model.editor &&
            !model.deleteTarget &&
            Alert(h, { variant: "destructive" })
              .attr("role", "alert")
              .children(AlertTitle(h).children(model.error)),
          result._tag === "Failure"
            ? h.div
                .class("planner-actions")
                .children(
                  h.p
                    .attr("role", "alert")
                    .children("Could not load the planner."),
                  button(
                    h,
                    "Try again",
                    Message.RequestedRetry(),
                    false,
                    "outline",
                  ),
                )
            : result._tag !== "Success" &&
              Loading(h, { props: { variant: "inline", label: "Loading…" } }),
          result._tag === "Success" && page(),
          modal(h, {
            open: editor !== null,
            title: editor
              ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}`
              : "",
            close: Message.Closed(),
            busy: model.busy,
            body: () =>
              h.div.children(
                editor &&
                  editorForm(h, {
                    editor,
                    labels: data.labels,
                    busy: model.busy,
                    error: model.deleteTarget ? "" : model.error,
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
                                ? blockFormInstants(
                                    fields,
                                    editor.fields,
                                    model.timeZone,
                                  )
                                : fields,
                          },
                        }),
                      ),
                    close: Message.Closed(),
                  }),
                deletableEditor &&
                  button(
                    h,
                    "Delete",
                    Message.DeleteRequested({ target: deletableEditor }),
                    model.busy,
                    "destructive",
                  ),
              ),
          }),
          AlertDialog(h, {
            key: "delete-confirmation",
            props: { open: model.deleteTarget !== null },
            onEmit: (event) =>
              event._tag === "RequestedClose" ? Message.Closed() : undefined,
            view: (dialog) =>
              dialog.portal(h.div)?.children(
                AlertDialogBackdrop(h, dialog),
                AlertDialogViewport(h, dialog).children(
                  AlertDialogPopup(h, dialog).children(
                    AlertDialogHeader(h).children(
                      AlertDialogTitle(h, dialog).children("Delete this item?"),
                      AlertDialogDescription(h, dialog).children(
                        "This action cannot be undone.",
                      ),
                    ),
                    model.deleteTarget &&
                      model.error &&
                      Alert(h, { variant: "destructive" })
                        .attr("role", "alert")
                        .children(AlertTitle(h).children(model.error)),
                    AlertDialogFooter(h).children(
                      dialog.initialFocus(
                        dialog.close(
                          Button(h, {
                            variant: "outline",
                            props: { disabled: model.busy },
                          }).children("Cancel"),
                        ),
                      ),
                      Button(h, {
                        variant: "destructive",
                        loading: model.busy,
                        onPress: Message.Confirmed(),
                      }).children(
                        model.busy ? "Deleting…" : "Delete permanently",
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
