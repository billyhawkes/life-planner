import { Chart, effectcnTheme } from "@krak-stack/registry/charts/html";
import { springChartMotion } from "@krak-stack/registry/charts/motion";
import {
  ChartNoAxesCombined,
  Gauge,
  History,
  LayoutGrid,
  Route,
  Timer,
} from "@krak-stack/registry/lucide-effect";
import { StatsCard } from "@krak-stack/registry/stats-card/html";
import { defineChart, lineY } from "@tanstack/charts";
import { createChartCursor, cursorHost } from "@tanstack/charts/cursor";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { tooltip } from "@tanstack/charts/tooltip";
import { DateTime } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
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
import { pageTabsListClass } from "@/components/page-tabs";
import { panelClass, panelTitle } from "@/components/panel";
import type { Options } from "@/components/records";
import { workoutActivityIcon } from "./workout-icon";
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
import { formatNumber } from "@/lib/format-number";
import { formatPace } from "@/services/workouts/helpers";
import type { Workout, WorkoutStats } from "@/services/workouts/schema";
import { StatsSearch } from "@/routes/workouts/route";
import { workoutTable } from "./table";

type Search = typeof StatsSearch.Type;

type Metric = NonNullable<Search["metric"]>;

const makeTrainingChart = (
  trends: readonly Workout[],
  metric: Metric,
  timeZone: string,
) => {
  const duration = metric === "duration";
  const distance = metric === "distance";
  const metricLabel = duration ? "Duration" : distance ? "Distance" : "Pace";
  const workouts = duration
    ? trends
    : trends.filter((workout) => (workout.distanceKilometres ?? 0) > 0);
  const rows = workouts.map((workout) => ({
    ...workout,
    date: DateTime.toDateUtc(DateTime.makeUnsafe(workout.startDate)),
    value: duration
      ? workout.durationMinutes
      : distance
        ? (workout.distanceKilometres ?? 0)
        : workout.durationMinutes / (workout.distanceKilometres ?? 1),
  }));
  const max = rows.reduce((value, row) => Math.max(value, row.value), 0);
  const min = rows.reduce((value, row) => Math.min(value, row.value), max);
  const padding = Math.max((max - min) * 0.15, max * 0.05, 0.25);
  const first = rows[0].date.getTime();
  const last = rows.at(-1)?.date.getTime() ?? first;
  const day = 86_400_000;
  const dateLabel = new Intl.DateTimeFormat("en", {
    timeZone,
    ...(last > first && last - first < day
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric" }),
  });
  const sessionDate = new Intl.DateTimeFormat("en", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const formatValue = (value: number) =>
    duration
      ? `${formatNumber(value)} min`
      : distance
        ? `${formatNumber(value)} km`
        : `${formatPace(value)} /km`;
  const ariaLabel = `${metricLabel} across ${rows.length} ${rows.length === 1 ? "session" : "sessions"}`;

  const definition = defineChart({
    marks: [
      lineY(rows, {
        x: "date",
        y: "value",
        key: "id",
        stroke: "var(--primary)",
        points: true,
      }),
    ],
    scales: {
      x: {
        scale:
          first === last
            ? scaleUtc().domain([first - day / 2, first + day / 2])
            : scaleUtc,
        axis: {
          ticks: {
            ...(first === last ? { values: [DateTime.toDateUtc(DateTime.makeUnsafe(first))] } : { count: 5 }),
            format: (value) => dateLabel.format(value),
          },
        },
      },
      y: {
        scale: scaleLinear().domain([
          metric === "pace" ? Math.max(0, min - padding) : 0,
          max + padding,
        ]),
        grid: true,
        axis: { ticks: { count: 5, format: formatValue } },
      },
    },
    theme: effectcnTheme,
    focus: "nearest-x",
    cursor: {
      use: cursorHost,
      controller: createChartCursor<Date, number>(),
      mode: "focus",
      pin: true,
    },
    tooltip: {
      use: tooltip,
      content: ([point]) => {
        if (!point) return { rows: [] };
        const { date, value, activityType, durationMinutes, distanceKilometres } =
          point.datum;
        const details = [{ label: metricLabel, value: formatValue(value) }];
        if (duration) details.push({ label: "Activity", value: activityType });
        else {
          details.push({
            label: "Duration",
            value: `${formatNumber(durationMinutes)} min`,
          });
          if (!distance) {
            details.push({
              label: "Distance",
              value: `${formatNumber(distanceKilometres ?? 0)} km`,
            });
          }
        }
        return { title: sessionDate.format(date), rows: details };
      },
    },
  });
  return { ariaLabel, height: 280, renderer: springChartMotion, definition };
};

// Tab lifecycle updates should not send a new definition and interrupt the spring.
const chartCache = new WeakMap<
  readonly Workout[],
  {
    metric: Metric;
    timeZone: string;
    chart: ReturnType<typeof makeTrainingChart>;
  }
>();

const trainingChart = <Msg>(
  h: Html.H<Msg>,
  trends: readonly Workout[],
  metric: Metric,
  timeZone: string,
  key: string,
): View.Content<Msg> => {
  let entry = chartCache.get(trends);
  if (entry?.metric !== metric || entry.timeZone !== timeZone) {
    entry = {
      metric,
      timeZone,
      chart: makeTrainingChart(trends, metric, timeZone),
    };
    chartCache.set(trends, entry);
  }
  return h.div.attrs({ role: "group", "aria-label": entry.chart.ariaLabel }).children(
    Chart(h, entry.chart).key(key),
    h.p.class("px-[0.4rem] text-xs text-muted-foreground").children(
      "Hover over the chart or use the arrow keys to explore sessions.",
    ),
  );
};

const ranges = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "all", label: "All time" },
];

const chartPanelClass = "transition-none data-[starting-style]:opacity-100";

export const StatsView = <Msg>(
  h: Html.H<Msg>,
  overview: typeof WorkoutStats.Type | null,
  search: Search,
  change: (search: Search) => Msg,
  menus: Pick<Options<Msg>, "openMenu" | "menuOpened" | "menuClosed">,
  timeZone: string,
  notices: View.Content<Msg> | undefined,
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
                TabsPanel(h, tabs, {
                  value: metric,
                  class: chartPanelClass,
                })?.children(
                  workouts.length > 0
                    ? trainingChart(
                        h, overview.trends, metric, timeZone,
                        `${activity}:${range}:${metric}`,
                      )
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
      TabsRoot(h, tabs, { class: "min-w-0 gap-0" }).children(
        TabsList(h, tabs, { class: pageTabsListClass }).attr("aria-label", "Workout views").children(
          TabsTab(h, tabs, { value: "overview" }).children(LayoutGrid(h), "Overview"),
          TabsTab(h, tabs, { value: "log" }).children(History(h), "Log"),
          TabsIndicator(h, tabs, { class: "bottom-0!" }),
        ),
        h.div.class("grid min-w-0 gap-4 pt-4").children(
          notices,
          TabsPanel(h, tabs, {
            value: "overview",
            class: chartPanelClass,
          })?.children(overviewContent),
          TabsPanel(h, tabs, { value: "log" })?.children(
            workoutTable(h, overview.recentWorkouts, timeZone),
          ),
        ),
      ),
  });
};
