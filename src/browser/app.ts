import { Command, Router, Subscription, UiSchema, type View } from "@effect/ui";
import { Button, FileDrop, NavigationMenu } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { Schema, Stream } from "effect";
import { selectedDay } from "@/services/timeline/helpers";
import { dateKey } from "@/services/workouts/helpers";
import { PlannerSnapshot } from "@/services/planner/schema";
import { Action, Editor, LoadPlanner, MutatePlanner, Outcome } from "./data";
import { editorForm, modal, names } from "./editor";
import {
  CreateMenu,
  days,
  goals,
  tasks,
  timeGoals,
  weekLinks,
} from "./records";
import { dayTimeline, weekTimeline } from "./timeline";
import { trainingStats } from "./stats";
import { PlannerCalendar } from "./calendar";
import { PlannerRoute, queryFiltersFor } from "./routes";

const Message = UiSchema.TaggedEnum({
  Routed: { route: PlannerRoute },
  ChangedStatsFilter: {
    key: Schema.Literals(["range", "metric", "activity"]),
    value: Schema.String,
  },
  Edit: { editor: Editor },
  Closed: {},
  Acted: { action: Action },
  Confirmed: {},
  DeleteRequested: { target: Editor },
  Completed: { outcome: Outcome },
  Tick: { now: Schema.Number },
  FileRejected: {},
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
  brand:
    "M12 22v-9M12 16C6 16 3 12 3 7c5 0 9 3 9 8m0-2c0-5 4-9 9-9 0 5-3 9-9 9",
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
  variant = "primary",
) =>
  Button(h, { props: { disabled }, onPress: message })
    .class("btn")
    .attr("data-variant", variant)
    .children(title);

const panel = <Msg>(
  h: Html.H<Msg>,
  title: string,
  content: View.Content<Msg>,
) =>
  h.section
    .class("card")
    .attr("data-size", "sm")
    .children(
      h.header.children(h.h2.children(title)),
      h.section.children(content),
    );
const mutate = (action: Action) =>
  MutatePlanner.make({ action }).pipe(
    Command.map((outcome) => Message.Completed({ outcome })),
  );

const ImportWorkouts = (h: Html.H<typeof Message.Type>, busy: boolean) =>
  FileDrop(h, {
    props: { accept: [".zip"], disabled: busy },
    onEmit: {
      Picked: ({ files }) =>
        files[0]
          ? Message.Acted({ action: Action.Import({ file: files[0] }) })
          : Message.FileRejected(),
      Rejected: () => Message.FileRejected(),
    },
    view: (fileDrop) =>
      fileDrop
        .root(h.section)
        .class("card planner-drop")
        .attr("data-size", "sm")
        .children(
          h.header.children(
            h.h2.children("Import Apple Health"),
            h.p.children(
              "Drop an Apple Health export ZIP here or choose a file.",
            ),
          ),
          h.footer.children(
            fileDrop
              .trigger(h.button.class("btn"))
              .children(busy ? "Importing…" : "Choose ZIP"),
          ),
        ),
  });

export const App = Html.component({
  name: "LifePlanner",
  restore: false,
  props: Schema.Struct({ route: PlannerRoute }),
  model: Schema.Struct({
    route: PlannerRoute,
    editor: Schema.NullOr(Editor),
    deleteTarget: Schema.NullOr(Editor),
    busy: Schema.Boolean,
    error: Schema.String,
    notice: Schema.String,
    now: Schema.Number,
    openMenu: Schema.NullOr(Schema.String),
  }).annotate({ identifier: "LifePlannerModel" }),
  message: Message,
  queries: {
    planner: {
      query: LoadPlanner,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => queryFiltersFor(model.route),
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
    now: Date.now(),
    openMenu: null,
  }),
  subscriptions: ({ model, queries }) => [
    Router.subscription(PlannerRoute, model.route, (route) =>
      Message.Routed({ route }),
    ),
    (["today", "week"].includes(model.route._tag) ||
      (queries.planner._tag === "Success" &&
        queries.planner.value.blocks.some((block) => !block.endTime))) &&
      Subscription.make(
        "Timer",
        Stream.tick("1 second").pipe(
          Stream.map(() => Message.Tick({ now: Date.now() })),
        ),
      ),
  ],
  update: {
    Routed: ($, { route }) =>
      $.evolve({
        route,
        editor: null,
        deleteTarget: null,
        error: "",
        openMenu: null,
      }),
    ChangedStatsFilter: ($, { key, value }) =>
      $.run(
        Router.patchSearch(
          PlannerRoute,
          $.model.route,
          { [key]: value },
          { history: "push" },
        ).pipe(Command.asNoop),
      ),
    Edit: ($, { editor }) =>
      $.model.busy
        ? $.model
        : $.evolve({ editor, openMenu: null, error: "", notice: "" }),
    Closed: ($) =>
      $.model.busy
        ? $.model
        : $.evolve({
            deleteTarget: null,
            editor: $.model.deleteTarget ? $.model.editor : null,
            error: "",
          }),
    Acted: ($, { action }) =>
      $.model.busy
        ? $.model
        : $.evolve({
            busy: true,
            error: "",
            notice: "",
          }).run(mutate(action)),
    DeleteRequested: ($, { target }) =>
      $.model.busy
        ? $.model
        : $.evolve({ deleteTarget: target, openMenu: null, error: "" }),
    Confirmed: ($) => {
      const target = $.model.deleteTarget;
      if ($.model.busy || !target?.id) return $.model;
      return $.evolve({ busy: true, error: "" }).run(
        mutate(Action.Delete({ kind: target.kind, id: target.id })),
      );
    },
    Completed: ($, { outcome }) =>
      outcome._tag === "Saved"
        ? $.evolve({
            busy: false,
            editor: null,
            deleteTarget: null,
            error: "",
            notice: outcome.notice,
          })
        : $.evolve({
            busy: false,
            error: outcome.message,
          }),
    Tick: ($, { now }) => $.evolve({ now }),
    FileRejected: ($) =>
      $.evolve({ error: "Choose one Apple Health ZIP archive." }),
    RequestedOpenPlannerMenu: ($, { key }) => $.evolve({ openMenu: key }),
    RequestedClosePlannerMenu: ($, { key }) =>
      $.model.openMenu === key ? $.evolve({ openMenu: null }) : $.model,
  },
  view: (h, model) => {
    const { editor } = model;
    const view = model.route._tag;
    const filter = queryFiltersFor(model.route);
    const day = selectedDay(model.route.search.day);
    const result = h.queries.planner;
    const data = result._tag === "Success" ? result.value : empty;
    const opts = {
      data,
      busy: model.busy,
      edit: (editor: Editor) => Message.Edit({ editor }),
      remove: (target: Editor) => Message.DeleteRequested({ target }),
      act: (action: Action) => Message.Acted({ action }),
      openMenu: model.openMenu,
      menuOpened: (key: string) => Message.RequestedOpenPlannerMenu({ key }),
      menuClosed: (key: string) => Message.RequestedClosePlannerMenu({ key }),
    };
    const patch = (key: "range" | "metric" | "activity", value: string) =>
      Message.ChangedStatsFilter({ key, value });
    const session = data.blocks.find((block) => block.endTime === null);
    const elapsed = session
      ? Math.max(
          0,
          Math.floor((model.now - Date.parse(session.startTime)) / 1000),
        )
      : 0;
    const labelId = data.labels[0]?.id;
    const weekDay = selectedDay(model.route.search.week ?? filter.week);
    const page = () =>
      PlannerRoute.match(model.route, {
        dashboard: () =>
          h.div.class("planner-panels").children(
            panel(
              h,
              "Inbox",
              tasks(
                h,
                data.tasks.filter((task) => task.date === null),
                opts,
              ),
            ),
            panel(h, "Personal goals", goals(h, opts)),
            panel(h, "Time goals", timeGoals(h, day, model.now, opts)),
          ),
        week: () => {
          const week = weekDay;
          return h.div
            .class("item-group")
            .children(
              weekTimeline(h, week, model.now, opts, weekLinks(week), labelId),
              panel(h, "Time goals", timeGoals(h, week, model.now, opts)),
            );
        },
        today: () =>
          h.div
            .class("planner-today")
            .children(
              days(h, data.days, opts, true),
              dayTimeline(h, day, model.now, opts, labelId),
            ),
        calendar: (route) =>
          PlannerCalendar(
            h,
            filter.month,
            dateKey(new Date(model.now)),
            opts,
            (month) =>
              PlannerRoute.print(
                PlannerRoute.calendar({ search: { ...route.search, month } }),
              ),
          ),
        stats: (route) => trainingStats(h, data.overview, route.search, patch),
        menu: () => ImportWorkouts(h, model.busy),
      });
    return h.div.class("planner-layout").children(
      h.aside.class("planner-sidebar").children(
        h.a
          .class("planner-brand")
          .attr("href", "/")
          .children(
            h.span.class("planner-brand-icon").children(icon(h, "brand")),
            "Life Planner",
          ),
        h.p
          .class("planner-nav-label")
          .attr("aria-hidden", "true")
          .children("Workspace"),
        NavigationMenu(h, {
          view: (nav) =>
            nav
              .root(h.nav)
              .attr("aria-label", "Planner views")
              .children(
                nav.list(h.ul.class("planner-nav")).children(
                  links.map((route) =>
                    nav.item(h.li.key(route._tag)).children(
                      nav
                        .link({
                          element: h.a
                            .class("btn")
                            .attr("data-size", "sm")
                            .attr(
                              "data-variant",
                              route._tag === view ? "secondary" : "ghost",
                            )
                            .attr("href", PlannerRoute.print(route)),
                          active: route._tag === view,
                        })
                        .children(
                          icon(h, route._tag),
                          h.span.children(labels[route._tag]),
                        ),
                    ),
                  ),
                ),
              ),
        }),
      ),
      h.main.class("planner-content").children(
        h.header.class("planner-heading").children(
          h.div.children(
            h.h1.children(labels[view]),
            h.p.children(descriptions[view]),
          ),
          h.div.class("planner-actions").children(
            session &&
              button(
                h,
                `Stop timer · ${Math.floor(elapsed / 3600)}:${String(Math.floor(elapsed / 60) % 60).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`,
                opts.act(Action.Stop({ id: session.id })),
                model.busy,
                "outline",
              ),
            result._tag === "Success" &&
              view !== "menu" &&
              view !== "stats" &&
              CreateMenu(h, opts, view === "week" ? weekDay : day, {
                scope: "header",
                dashboard: view === "dashboard",
              }),
          ),
        ),
        model.notice && h.p.attr("role", "status").children(model.notice),
        model.error &&
          !model.editor &&
          !model.deleteTarget &&
          h.p
            .attr("role", "alert")
            .class("alert")
            .attr("data-variant", "destructive")
            .children(model.error),
        result._tag !== "Success" &&
          h.p
            .attr("role", result._tag === "Failure" ? "alert" : "status")
            .children(
              result._tag === "Failure"
                ? "Could not load the planner. Reload to try again."
                : "Loading…",
            ),
        result._tag === "Success" && page(),
        modal(h, {
          open: editor !== null || model.deleteTarget !== null,
          title: model.deleteTarget
            ? "Delete this item?"
            : editor
              ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}`
              : "",
          close: Message.Closed(),
          busy: model.busy,
          body: () =>
            model.deleteTarget
              ? h.div.children(
                  h.p.children(model.error || "This action cannot be undone."),
                  h.div.children(
                    button(
                      h,
                      "Cancel",
                      Message.Closed(),
                      model.busy,
                      "outline",
                    ),
                    button(
                      h,
                      "Delete permanently",
                      Message.Confirmed(),
                      model.busy,
                      "destructive",
                    ),
                  ),
                )
              : h.div.children(
                  editor &&
                    editorForm(h, {
                      editor,
                      labels: data.labels,
                      busy: model.busy,
                      error: model.error,
                      submit: (fields) =>
                        opts.act(
                          Action.Save({ editor: { ...editor, fields } }),
                        ),
                      close: Message.Closed(),
                    }),
                  editor?.id &&
                    editor.kind !== "label" &&
                    button(
                      h,
                      "Delete",
                      Message.DeleteRequested({ target: editor }),
                      model.busy,
                      "destructive",
                    ),
                ),
        }),
      ),
    );
  },
});
