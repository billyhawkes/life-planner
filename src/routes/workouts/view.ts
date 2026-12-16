import {
  ChartNoAxesCombined,
  Gauge,
  History,
  LayoutGrid,
  Route,
  Timer,
} from "@krak-stack/registry/lucide-effect";
import { StatsCard } from "@krak-stack/registry/stats-card/html";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select, Tabs } from "effect/ui/kit";
import {
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPopup,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/components/effectcn/select";
import { panelClass, panelTitle } from "@/components/panel";
import type { Options } from "@/components/records";
import { workoutActivityIcon } from "@/components/workout-icon";
import {
  defaultWorkoutActivity,
  workoutActivity,
  workoutActivityChoices,
} from "@/services/workouts/activities";
import {
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsRoot,
  TabsTab,
} from "@/components/effectcn/tabs";
import { Schema } from "effect";
import { Workout } from "@/services/workouts/schema";
import { formatNumber, formatPace } from "@/services/workouts/helpers";
import type { WorkoutStats } from "@/services/workouts/schema";
import { StatsSearch } from "./route";
import { workoutTable } from "./table";

const ChartMessage = UiSchema.TaggedEnum({
  Inspect: { index: Schema.Number },
  Navigate: { key: Schema.String },
  Clear: {},
});
const Chart = Html.component({
  name: "TrainingChart",
  message: ChartMessage,
  props: Schema.Struct({
    workouts: Schema.Array(Workout),
    metric: Schema.Literals(["pace", "distance", "duration"]),
  }),
  model: Schema.Struct({ active: Schema.NullOr(Schema.Number) }),
}).make({
  init: () => ({ active: null }),
  update: {
    Inspect: ($, { index }) => ({ active: index }),
    Clear: () => ({ active: null }),
    Navigate: ($, { key }) => {
      const last = $.props.workouts.length - 1;
      const current = $.model.active ?? 0;
      return {
        active:
          key === "Home"
            ? 0
            : key === "End"
              ? last
              : Math.min(
                  last,
                  Math.max(0, current + (key === "ArrowLeft" ? -1 : 1)),
                ),
      };
    },
  },
  view: (h, { active }) => {
    const { workouts, metric } = h.props;
    const distance = metric === "distance";
    const duration = metric === "duration";
    const values = workouts.map((workout) =>
      duration
        ? workout.durationMinutes
        : distance
        ? (workout.distanceKilometres ?? 0)
        : workout.durationMinutes / (workout.distanceKilometres ?? 1),
    );
    const times = workouts.map((workout) => Date.parse(workout.startDate));
    const first = times[0] ?? 0;
    const last = times.at(-1) ?? first;
    const max = values.reduce((a, b) => Math.max(a, b), 0);
    const min = values.reduce((a, b) => Math.min(a, b), max);
    const padding = Math.max((max - min) * 0.15, max * 0.05, 0.25);
    const low = metric !== "pace" ? 0 : Math.max(0, min - padding);
    const high = max + padding;
    const x = (time: number) =>
      first === last ? 460 : 80 + ((time - first) / (last - first)) * 760;
    const y = (value: number) => 270 - ((value - low) / (high - low)) * 240;
    const label = (value: number) =>
      duration ? `${formatNumber(value)} min` : distance ? `${formatNumber(value)} km` : `${formatPace(value)} /km`;
    const points = values.map((value, index) => ({
      x: x(times[index]),
      y: y(value),
    }));
    const point = active === null ? undefined : points[active];
    const selected = active === null ? undefined : workouts[active];
    const details =
      selected && active !== null
        ? {
            date: new Date(selected.startDate).toLocaleString("en"),
            value: label(values[active]),
            summary: duration
              ? selected.activityType
              : `${formatNumber(selected.durationMinutes)} min${distance ? "" : ` · ${formatNumber(selected.distanceKilometres ?? 0)} km`}`,
          }
        : undefined;
    const dateTicks =
      first === last
        ? [first]
        : Array.from({ length: 5 }, (_, i) => first + ((last - first) * i) / 4);
    return h.div.children(
      h.div.class("overflow-x-auto p-[0.2rem]").children(
        h.div.class("relative min-w-[30rem]").children(
          h.svg
            .class("block w-full focus-visible:outline-offset-[-2px]")
            .attrs({
              viewBox: "0 0 880 320",
              tabindex: "0",
              role: "group",
               "aria-label": `${duration ? "Duration" : distance ? "Distance" : "Pace"} across ${workouts.length} ${workouts.length === 1 ? "session" : "sessions"}`,
              "aria-describedby": h.id("chart-help"),
            })
            .on("focus", ChartMessage.Inspect({ index: 0 }))
            .on("blur", ChartMessage.Clear())
            .on("pointerleave", ChartMessage.Clear())
            .on(
              "keydown",
              ({ key }) =>
                key === "Escape"
                  ? ChartMessage.Clear()
                  : ["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)
                    ? ChartMessage.Navigate({ key })
                    : undefined,
              { preventDefault: true },
            )
            .children(
              Array.from({ length: 5 }, (_, i) => {
                const value = low + ((high - low) * i) / 4;
                return h.g.key(`value-${i}`).children(
                  h.line.class("stroke-border").attrs({
                    x1: "80",
                    x2: "840",
                    y1: String(y(value)),
                    y2: String(y(value)),
                  }),
                  h.svgText
                    .class("fill-muted-foreground text-xs")
                    .attrs({
                      x: "68",
                      y: String(y(value) + 4),
                      "text-anchor": "end",
                    })
                    .children(label(value)),
                );
              }),
              dateTicks.map((time) =>
                h.svgText
                  .key(`date-${time}`)
                  .class("fill-muted-foreground text-xs")
                  .attrs({
                    x: String(x(time)),
                    y: "303",
                    "text-anchor": "middle",
                  })
                  .children(
                    last > first && last - first < 86_400_000
                      ? new Date(time).toLocaleTimeString("en", {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : new Date(time).toLocaleDateString("en", {
                          month: "short",
                          day: "numeric",
                        }),
                  ),
              ),
              h.polyline.class("stroke-primary stroke-[2.5]").attrs({
                fill: "none",
                points: points.map((p) => `${p.x},${p.y}`).join(" "),
              }),
              points.map((p, i) =>
                h.circle
                  .key(workouts[i].id)
                  .class("fill-primary stroke-card stroke-[1.5]")
                  .attrs({
                    cx: String(p.x),
                    cy: String(p.y),
                    r: "4",
                  }),
              ),
              point &&
                h.g.children(
                  h.line.class("stroke-border").attrs({
                    x1: String(point.x),
                    x2: String(point.x),
                    y1: "30",
                    y2: "270",
                  }),
                  h.circle
                    .class("fill-primary stroke-card stroke-[1.5]")
                    .attrs({
                      cx: String(point.x),
                      cy: String(point.y),
                      r: "6",
                    }),
                ),
              points.map((p, i) => {
                const left = i === 0 ? 80 : (points[i - 1].x + p.x) / 2;
                const right =
                  i === points.length - 1 ? 840 : (p.x + points[i + 1].x) / 2;
                return h.rect
                  .key(`hit-${workouts[i].id}`)
                  .attrs({
                    x: String(left),
                    y: "24",
                    width: String(right - left),
                    height: "252",
                    fill: "transparent",
                  })
                  .on("pointerenter", ChartMessage.Inspect({ index: i }))
                  .on("click", ChartMessage.Inspect({ index: i }));
              }),
            ),
          point &&
            details &&
            h.div
              .class(
                "pointer-events-none absolute z-10 grid w-max max-w-48 gap-0.5 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float",
                point.x > 440 ? "-translate-x-full -ms-2" : "ms-2",
                point.y < 120 ? "mt-2" : "-translate-y-full -mt-2",
              )
              .attrs({
                role: "tooltip",
                style: `left:${(point.x / 880) * 100}%;top:${(point.y / 320) * 100}%`,
              })
              .children(
                h.span.class("text-muted-foreground").children(details.date),
                h.strong.children(details.value),
                h.span.class("text-muted-foreground").children(details.summary),
              ),
        ),
      ),
      h.p
        .class("px-[0.4rem] text-xs text-muted-foreground")
        .attr("id", h.id("chart-help"))
        .children(
          "Hover over the chart or use the arrow keys to explore sessions.",
        ),
      h.p
        .class("sr-only")
        .attr("role", "status")
        .children(
          details
            ? `${details.date} · ${details.value} · ${details.summary}`
            : "",
        ),
    );
  },
});

type Search = typeof StatsSearch.Type;
const ranges = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "all", label: "All time" },
];

export const StatsView = <Msg>(
  h: Html.H<Msg>,
  overview: typeof WorkoutStats.Type | null,
  search: Search,
  change: (search: Search) => Msg,
  menus: Pick<Options<Msg>, "openMenu" | "menuOpened" | "menuClosed">,
  timeZone: string,
): View.Content<Msg> => {
  if (!overview) return h.p.children("No workout data.");
  const selectedActivity = workoutActivity(search.activity ?? defaultWorkoutActivity.value);
  const activity = selectedActivity.value;
  const activities = workoutActivityChoices([...overview.activityTypes, activity]);
  const ActivityIcon = workoutActivityIcon(activity);
  const withDistance = overview.trends.filter(
    (workout) => (workout.distanceKilometres ?? 0) > 0,
  );
  const metric = search.metric ??
    (withDistance.length || activity === "running" || activity === "cycling"
      ? "pace"
      : "duration");
  const range = search.range ?? "all";
  const changeSearch = (input: unknown) => {
    const search = Schema.decodeUnknownOption(StatsSearch)(input);
    return search._tag === "Some" ? change(search.value) : undefined;
  };
  const workouts = metric === "duration" ? overview.trends : withDistance;
  const overviewContent = h.div.class("grid min-w-0 gap-4").children(
    h.section.children(
      h.div
        .class(
          "grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4",
        )
        .children(
          [
            [
              "Workouts this week",
              formatNumber(overview.completedCount),
              "Completed sessions",
            ],
            [
              "Distance this week",
              `${formatNumber(overview.distanceKilometres)} km`,
              "Running and cycling",
            ],
            [
              "Current running pace",
              overview.currentPace === null
                ? "—"
                : formatPace(overview.currentPace),
              "Minutes per kilometre",
            ],
          ].map(([title, value, description]) =>
            StatsCard(h, {
              key: title,
              props: { title, value, description, size: "sm" },
            }),
          ),
        ),
    ),
    h.section
      .class(panelClass)
      .attr("data-size", "sm")
      .children(
        h.header.class("px-4").children(
          panelTitle(h, "Training trends", ChartNoAxesCombined),
          h.p
            .class("text-sm text-muted-foreground")
            .children(
               `${workouts.length} completed ${workouts.length === 1 ? "session" : "sessions"} · ${range === "all" ? "All time" : `Last ${range} days`} · ${metric === "duration" ? "Duration per session" : metric === "distance" ? "Distance per session" : "Lower pace is faster"}`,
            ),
          h.div
            .class("mt-2 flex flex-wrap items-center gap-[0.65rem]")
            .children(
              Select(h, {
                key: "activity",
                props: {
                  value: activity,
                  items: activities,
                  open: menus.openMenu === "stats-activity",
                  alignItemWithTrigger: false,
                },
                onEmit: {
                  RequestedOpen: () => menus.menuOpened("stats-activity"),
                  RequestedClose: () => menus.menuClosed("stats-activity"),
                  Picked: ({ value }) => changeSearch({ activity: value }),
                  Settled: () => undefined,
                },
                view: (select) =>
                  h.div.children(
                    SelectTrigger(h, select, { size: "sm" })
                      .attr("aria-label", "Chart activity")
                      .children(
                        ActivityIcon(h, { size: 15 }),
                        SelectValue(h, select, { class: "flex-1 text-start" }),
                        SelectIcon(h, select),
                      ),
                    SelectPositioner(h, select)?.children(
                      SelectPopup(h, select, { size: "sm" }).children(
                        activities.map(({ value, label }) => {
                          const Icon = workoutActivityIcon(value);
                          return SelectItem(h, select, { value }).children(
                            Icon(h, { size: 15 }),
                            SelectItemText(h, select).children(label),
                            SelectItemIndicator(h, select, { value }),
                          );
                        }),
                      ),
                    ),
                  ),
              }),
              Select(h, {
                key: "range",
                props: {
                  value: range,
                  items: ranges,
                  open: menus.openMenu === "stats-range",
                  alignItemWithTrigger: false,
                },
                onEmit: {
                  RequestedOpen: () => menus.menuOpened("stats-range"),
                  RequestedClose: () => menus.menuClosed("stats-range"),
                  Picked: ({ value }) => changeSearch({ range: value }),
                  Settled: () => undefined,
                },
                view: (select) =>
                  h.div.children(
                    SelectTrigger(h, select, { size: "sm" })
                      .attr("aria-label", "Chart time range")
                      .children(SelectValue(h, select), SelectIcon(h, select)),
                    SelectPositioner(h, select)?.children(
                      SelectPopup(h, select, { size: "sm" }).children(
                        ranges.map(({ value, label }) =>
                          SelectItem(h, select, { value }).children(
                            SelectItemText(h, select).children(label),
                            SelectItemIndicator(h, select, { value }),
                          ),
                        ),
                      ),
                    ),
                  ),
              }),
            ),
        ),
        h.section.class("px-4").children(
          Tabs(h, {
            key: "metric",
            props: {
              value: metric,
              tabs: [{ value: "pace" }, { value: "distance" }, { value: "duration" }],
            },
            onEmit: {
              Selected: ({ value }) => changeSearch({ metric: value }),
            },
            view: (tabs) =>
              TabsRoot(h, tabs).children(
                TabsList(h, tabs)
                  .attr("aria-label", "Chart metric")
                  .children(
                    TabsTab(h, tabs, { value: "pace" }).children(Gauge(h), "Pace"),
                    TabsTab(h, tabs, { value: "distance" }).children(Route(h), "Distance"),
                    TabsTab(h, tabs, { value: "duration" }).children(Timer(h), "Duration"),
                    TabsIndicator(h, tabs),
                  ),
                TabsPanel(h, tabs, { value: metric })?.children(
                  workouts.length > 0
                    ? Chart(h, {
                        key: `${activity}:${metric}:${range}`,
                        props: { workouts, metric },
                      })
                    : h.p.children(
                        metric === "duration"
                          ? "Complete a workout of this type to see your trends."
                          : "No completed workouts with recorded distance. Try Duration to see sessions without distance.",
                      ),
                ),
              ),
          }),
        ),
      ),
  );
  return Tabs(h, {
    key: "workouts",
    props: {
      value: search.tab ?? "overview",
      tabs: [{ value: "overview" }, { value: "log" }],
    },
    onEmit: {
      Selected: ({ value }) => changeSearch({ tab: value }),
    },
    view: (tabs) =>
      TabsRoot(h, tabs, { class: "min-w-0" }).children(
        TabsList(h, tabs).attr("aria-label", "Workout views").children(
          TabsTab(h, tabs, { value: "overview" }).children(LayoutGrid(h), "Overview"),
          TabsTab(h, tabs, { value: "log" }).children(History(h), "Log"),
          TabsIndicator(h, tabs),
        ),
        TabsPanel(h, tabs, { value: "overview" })?.children(overviewContent),
        TabsPanel(h, tabs, { value: "log" })?.children(
          workoutTable(h, overview.recentWorkouts, timeZone),
        ),
      ),
  });
};
