import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Tabs } from "@effect/ui-kit";
import { Schema } from "effect";
import { Workout } from "@/services/workouts/schema";
import { formatNumber, formatPace } from "@/services/workouts/helpers";
import type { PlannerSnapshot } from "@/services/planner/schema";
import { PlannerRoute } from "./routes";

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
    distance: Schema.Boolean,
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
    const { workouts, distance } = h.props;
    const values = workouts.map((workout) =>
      distance
        ? (workout.distanceKilometres ?? 0)
        : workout.durationMinutes / (workout.distanceKilometres ?? 1),
    );
    const times = workouts.map((workout) => Date.parse(workout.startDate));
    const first = times[0] ?? 0;
    const last = times.at(-1) ?? first;
    const max = values.reduce((a, b) => Math.max(a, b), 0);
    const min = values.reduce((a, b) => Math.min(a, b), max);
    const padding = Math.max((max - min) * 0.15, max * 0.05, 0.25);
    const low = distance ? 0 : Math.max(0, min - padding);
    const high = max + padding;
    const x = (time: number) =>
      first === last ? 460 : 80 + ((time - first) / (last - first)) * 760;
    const y = (value: number) => 270 - ((value - low) / (high - low)) * 240;
    const label = (value: number) =>
      distance ? `${formatNumber(value)} km` : `${formatPace(value)} /km`;
    const points = values.map((value, index) => ({
      x: x(times[index]),
      y: y(value),
    }));
    const point = active === null ? undefined : points[active];
    const selected = active === null ? undefined : workouts[active];
    const dateTicks =
      first === last
        ? [first]
        : Array.from({ length: 5 }, (_, i) => first + ((last - first) * i) / 4);
    return h.div.children(
      h.div.class("training-chart-scroll").children(
        h.svg
          .class("training-chart")
          .attrs({
            viewBox: "0 0 880 320",
            tabindex: "0",
            role: "group",
            "aria-label": `${distance ? "Distance" : "Pace"} across ${workouts.length} sessions`,
          })
          .on("focus", ChartMessage.Inspect({ index: 0 }))
          .on("blur", ChartMessage.Clear())
          .on("mouseleave", ChartMessage.Clear())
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
                h.line.class("training-gridline").attrs({
                  x1: "80",
                  x2: "840",
                  y1: String(y(value)),
                  y2: String(y(value)),
                }),
                h.svgText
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
            h.polyline.class("training-series").attrs({
              fill: "none",
              points: points.map((p) => `${p.x},${p.y}`).join(" "),
            }),
            points.map((p, i) =>
              h.circle
                .key(workouts[i].id)
                .class("training-point")
                .attrs({
                  cx: String(p.x),
                  cy: String(p.y),
                  r: "4",
                }),
            ),
            point &&
              h.g.class("training-selection").children(
                h.line.class("training-gridline").attrs({
                  x1: String(point.x),
                  x2: String(point.x),
                  y1: "30",
                  y2: "270",
                }),
                h.circle.class("training-point").attrs({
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
                .on("mouseenter", ChartMessage.Inspect({ index: i }))
                .on("click", ChartMessage.Inspect({ index: i }));
            }),
          ),
      ),
      h.p
        .class("training-detail")
        .attr("role", "status")
        .children(
          selected && active !== null
            ? `${new Date(selected.startDate).toLocaleString("en")} · ${label(values[active])} · ${formatNumber(selected.durationMinutes)} min · ${formatNumber(selected.distanceKilometres ?? 0)} km`
            : "Hover over the chart or use the arrow keys to explore sessions.",
        ),
    );
  },
});

type Search = typeof PlannerRoute.cases.stats.Type.search;

export const trainingStats = <Msg>(
  h: Html.H<Msg>,
  overview: PlannerSnapshot["overview"],
  search: Search,
  change: (field: "range" | "metric" | "activity", value: string) => Msg,
) => {
  if (!overview) return h.p.children("No workout data.");
  const cycling = search.activity === "cycling";
  const activity = cycling ? "cycling" : "running";
  const distance = search.metric === "distance";
  const range = ["30", "90", "365"].includes(search.range ?? "")
    ? search.range
    : "all";
  const workouts = overview.trends.filter(
    (workout) => (workout.distanceKilometres ?? 0) > 0,
  );
  return h.div.class("item-group").children(
    h.section.children(
      h.h2.class("stats-title").children("Workout overview"),
      h.div.class("stats-overview").children(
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
          h.article
            .key(title)
            .class("card stats-metric")
            .attr("data-size", "sm")
            .children(
              h.header.children(h.h3.children(title)),
              h.section.children(
                h.strong.children(value),
                h.p.children(description),
              ),
            ),
        ),
      ),
    ),
    h.section
      .class("card")
      .attr("data-size", "sm")
      .children(
        h.header.class("training-heading").children(
          h.h2.children("Training trends"),
          h.p.children(
            `${workouts.length} completed ${cycling ? "rides" : "runs"} · ${range === "all" ? "All time" : `Last ${range} days`} · ${distance ? "Distance per session" : "Lower pace is faster"}`,
          ),
          h.div.class("planner-actions").children(
            h.select
              .class("select")
              .attrs({ "aria-label": "Chart time range", "data-size": "sm" })
              .on("change", ({ value }) => change("range", value))
              .children(
                [
                  ["30", "30 days"],
                  ["90", "90 days"],
                  ["365", "1 year"],
                  ["all", "All time"],
                ].map(([value, name]) =>
                  h.option
                    .key(value)
                    .attrs({
                      value,
                      selected: range === value ? "" : undefined,
                    })
                    .children(name),
                ),
              ),
          ),
        ),
        h.section.children(
          Tabs(h, {
            key: "activity",
            props: {
              value: activity,
              tabs: [{ value: "running" }, { value: "cycling" }],
            },
            onEmit: { Selected: ({ value }) => change("activity", value) },
            view: (tabs) =>
              tabs.root(h.div.class("tabs activity-tabs")).children(
                tabs
                  .list(h.div.attr("aria-label", "Chart activity"))
                  .children(
                    tabs
                      .tab({ element: h.button, value: "running" })
                      .children("Running"),
                    tabs
                      .tab({ element: h.button, value: "cycling" })
                      .children("Cycling"),
                  ),
                tabs.panel({ element: h.div, value: activity })?.children(
                  Tabs(h, {
                    key: "metric",
                    props: {
                      value: distance ? "distance" : "pace",
                      tabs: [{ value: "pace" }, { value: "distance" }],
                    },
                    onEmit: {
                      Selected: ({ value }) => change("metric", value),
                    },
                    view: (tabs) =>
                      tabs.root(h.div.class("tabs")).children(
                        tabs
                          .list(h.div.attr("aria-label", "Chart metric"))
                          .children(
                            tabs
                              .tab({ element: h.button, value: "pace" })
                              .children("Pace"),
                            tabs
                              .tab({ element: h.button, value: "distance" })
                              .children("Distance"),
                          ),
                        tabs
                          .panel({
                            element: h.div,
                            value: distance ? "distance" : "pace",
                          })
                          ?.children(
                            workouts.length > 0
                              ? Chart(h, {
                                  key: `${cycling}:${distance}:${range}`,
                                  props: { workouts, distance },
                                })
                              : h.p.children(
                                  `Complete a ${cycling ? "ride" : "run"} with recorded distance to see your trends.`,
                                ),
                          ),
                      ),
                  }),
                ),
              ),
          }),
        ),
      ),
  );
};
