import { Chart, effectcnTheme } from "@krak-stack/registry/charts/html";
import { motionFromZero, springChartMotion } from "@krak-stack/registry/charts/motion";
import { StatsCard, statsCardTabsClasses } from "@krak-stack/registry/stats-card/html";
import { barY, defineChart, ruleY, stack, type ChartControl, type ResponsiveChartDefinition } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { instantMillis } from "@/lib/planner-date";
import type { Html } from "effect/ui/html";
import { Tabs } from "effect/ui/kit";
import { Button } from "@/components/effectcn/button";
import { TabsPanel, TabsRoot } from "@/components/effectcn/tabs";
import { panelClass } from "@/components/panel";
import { budgetInsights, budgetPeriodIsYear, cashFlowCategories, netCashFlow, type BudgetInsightRow } from "@/services/budgets/client/summary";
import { dollars } from "./table";

const shortMonth = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const axisDollars = new Intl.NumberFormat("en-CA", {
  style: "currency", currency: "CAD", notation: "compact", maximumFractionDigits: 1,
});
const wholeDollars = new Intl.NumberFormat("en-CA", {
  style: "currency", currency: "CAD", maximumFractionDigits: 0,
});
const monthDate = (month: string) => instantMillis(`${month}-01`);
export const budgetPeriodLabel = (period: string) =>
  budgetPeriodIsYear(period) ? `Full year ${period}` : longMonth.format(monthDate(period));

export type BudgetMetric = "spending" | "cash-flow";
export type BudgetChartKind = BudgetMetric | "spending-by-account";

const budgetBarMark = "budget-bars";
const budgetChartMotion = motionFromZero(springChartMotion, { markIds: [budgetBarMark] });
const yAxisTicks = { size: 4, padding: 4 };
const yAxisLabelInset = yAxisTicks.size + yAxisTicks.padding;
const badgeFontSize = 10;
const badgeFontWeight = 600;
const badgePaddingX = 4;
const badgeTextContexts = new WeakMap<Document, CanvasRenderingContext2D | null>();

const badgeWidthForLabel = (label: string) => {
  // The chart's SVG text inherits the app font. Measure on layout so a
  // redraw after the web font loads also updates the badge.
  const font = typeof document === "undefined" ? undefined
    : document.defaultView?.getComputedStyle(document.body);
  if (font) {
    let context = badgeTextContexts.get(document);
    if (context === undefined) {
      context = document.createElement("canvas").getContext("2d");
      badgeTextContexts.set(document, context);
    }
    if (context) {
      context.font = `${badgeFontWeight} ${badgeFontSize}px ${font.fontFamily}`;
      context.textAlign = "right";
      const { width, actualBoundingBoxLeft } = context.measureText(label);
      return Math.ceil(Math.max(width, actualBoundingBoxLeft || 0)) + badgePaddingX * 2;
    }
  }
  // Keep non-browser chart rendering deterministic when font metrics aren't available.
  return label.length * badgeFontSize * 0.8 + badgePaddingX * 2;
};

const averageBadge = (cents: number, label: string, width: number): ChartControl => ({
  id: "average-expenses-badge",
  // Paint over the axis labels so a nearby tick doesn't show through the badge.
  resolve: ({ chart, scales }) => {
    const labelX = chart.x - yAxisLabelInset;
    const y = scales.y.map(cents);
    return { nodes: [
      {
        kind: "rect", key: "average-expenses-badge",
        x: labelX + badgePaddingX - width, y: y - 7, width, height: 14, radius: 3,
        style: { fill: "var(--foreground)" },
      },
      {
        kind: "label", key: "average-expenses-label",
        // The SVG middle baseline puts the currency glyphs slightly above center.
        x: labelX, y: y + 1, text: label, anchor: "end", baseline: "middle",
        fontSize: badgeFontSize, fontWeight: badgeFontWeight, style: { fill: "var(--background)" },
      },
    ] };
  },
});

const averageBadgeLayout = (cents: number, label: string) => {
  const width = badgeWidthForLabel(label);
  return {
    margin: { top: 12, left: Math.max(52, width + yAxisLabelInset - badgePaddingX + 4) },
    controls: [averageBadge(cents, label, width)],
  };
};

const cashFlowColors = new Map([
  ["Money in", "oklch(55% 0.14 155)"],
  ["Spending", "oklch(58% 0.18 30)"],
  ["Investing", "oklch(56% 0.17 300)"],
]);

export const makeBudgetChart = (
  data: ReturnType<typeof budgetInsights>, period: string, kind: BudgetChartKind, filter?: string,
): {
  definition: ResponsiveChartDefinition<(typeof data.spending)[number], string, number, "dom">;
  categories: readonly string[];
  colors: string[];
  averageLabel: string | null;
  selected: string | undefined;
  hasSegments: boolean;
} | null => {
  const isSpending = kind !== "cash-flow";
  const byAccount = kind === "spending-by-account";
  const yearly = budgetPeriodIsYear(period);
  const { buckets, details } = data;
  const allSegments = byAccount ? data.spendingByAccount : isSpending ? data.spending : data.cashFlow;
  if (!allSegments.length) return null;
  const categories = isSpending ? [...new Set(allSegments.map(({ category }) => category))].sort() : cashFlowCategories;
  const selected = filter !== undefined && categories.some((category) => category === filter) ? filter : undefined;
  const segments = selected === undefined ? allSegments : allSegments.filter(({ category }) => category === selected);
  const average = !isSpending || !yearly || !segments.length ? null : selected === undefined ? data.average
    : segments.reduce((sum, { cents }) => sum + cents, 0) / segments.length;
  const averageAmount = average === null ? null : dollars(average);
  const averageLabel = averageAmount === null ? null : `Average monthly expenses: ${averageAmount}`;
  const badgeLabel = average === null ? null : wholeDollars.format(average / 100);
  const colors = categories.map((category, index) =>
    isSpending ? `oklch(${index % 2 ? "65%" : "55%"} 0.15 ${(index * 137.5 + 250) % 360})`
      : cashFlowColors.get(category) ?? "var(--muted-foreground)",
  );
  const colorByCategory = new Map(categories.map((category, index) => [category, colors[index]]));
  const marks = [
    barY(segments, {
      id: budgetBarMark,
      x: "bucket", y: "cents", color: "category",
      key: ({ bucket, category }) => `${bucket}:${category}`,
      layout: stack({ order: categories }),
      radius: { end: 4 },
    }),
    decorative(ruleY([0], { stroke: "var(--muted-foreground)", strokeOpacity: 0.5 })),
    ...(average === null ? [] : [
      decorative(ruleY([average], {
        stroke: "var(--foreground)", strokeWidth: 2, strokeDasharray: "6 4",
      })),
    ]),
  ];
  const definition = defineChart(({ width }) => ({
    marks,
    ...(average === null || badgeLabel === null ? {} : averageBadgeLayout(average, badgeLabel)),
    scales: {
      x: {
        // Keep periods with no data in the domain.
        scale: scaleBand<string>().domain(buckets).padding(0.24),
        axis: {
          ticks: {
            values: yearly && width < 520 ? buckets.filter((_, index) => index % 2 === 0) : buckets,
            format: (bucket: string) => (yearly ? shortMonth : longMonth).format(monthDate(bucket)),
          },
        },
      },
      y: {
        scale: scaleLinear,
        grid: true,
        axis: { ticks: { ...yAxisTicks, count: 5, format: (cents: number) => axisDollars.format(cents / 100) } },
      },
    },
    color: { domain: categories, range: colors },
    theme: effectcnTheme,
  }), {
    focus: "nearest-x",
    tooltip: {
      use: tooltip,
      content: ([point]) => {
        if (!point) return { rows: [] };
        const { bucket } = point.datum;
        const summary = details.get(bucket);
        if (!summary) return { rows: [] };
        return {
          title: longMonth.format(monthDate(bucket)),
          rows: selected !== undefined ? [{
            label: selected, value: dollars(isSpending ? point.datum.cents : Math.abs(point.datum.cents)),
          }] : isSpending ? [
            { label: "Net expenses", value: dollars(summary.spending) },
            ...[...(byAccount ? summary.accounts : summary.categories)].map(([label, cents]) => {
              const color = colorByCategory.get(label);
              return { label, value: dollars(cents), ...(color === undefined ? {} : { color }) };
            }),
          ] : [
            {
              label: "Net cash flow",
              value: dollars(netCashFlow(summary.allocation)),
            },
            ...cashFlowCategories.map((category) => {
              const color = cashFlowColors.get(category);
              return { label: category, value: dollars(summary.allocation[category]), ...(color === undefined ? {} : { color }) };
            }),
          ],
        };
      },
    },
  });
  return { definition, categories, colors, averageLabel, selected, hasSegments: segments.length > 0 };
};

type ChartCache = Map<string | undefined, ReturnType<typeof makeBudgetChart>>;
const overviewCache = new WeakMap<
  readonly BudgetInsightRow[],
  { period: string; data: ReturnType<typeof budgetInsights>; charts: Record<BudgetChartKind, ChartCache> }
>();

export const budgetInsightsView = <Msg>(
  h: Html.H<Msg>,
  rows: readonly BudgetInsightRow[],
  period: string,
  metric: BudgetMetric,
  onSelect: (value: string) => Msg | undefined,
  filters: Partial<Record<BudgetChartKind, string>>,
  onFilter: (chart: BudgetChartKind, category: string) => Msg,
) => {
  let entry = overviewCache.get(rows);
  if (entry?.period !== period) {
    const data = budgetInsights(rows, period);
    entry = { period, data, charts: {
      spending: new Map(), "spending-by-account": new Map(), "cash-flow": new Map(),
    } };
    overviewCache.set(rows, entry);
  }
  const { data, charts } = entry;
  const yearly = budgetPeriodIsYear(period);
  const chartPanel = (value: BudgetChartKind) => {
    const filter = filters[value];
    const cache = charts[value];
    if (!cache.has(filter)) cache.set(filter, makeBudgetChart(data, period, value, filter));
    const chart = cache.get(filter) ?? null;
    const spending = value !== "cash-flow";
    const heading = value === "spending-by-account" ? "Spending by account"
      : spending ? "Spending by category" : yearly ? "Cash flow by month" : "Cash flow";
    const title = `${heading} · ${budgetPeriodLabel(period)}`;
    const chartTitle = chart?.selected === undefined ? title : `${title} · ${chart.selected}`;
    return h.section.class(panelClass).attr("aria-label", title).children(
      h.h3.class("px-4 font-semibold").children(heading),
      h.div.class("grid min-w-0 gap-3 px-4").children(
        chart === null
          ? h.p.class("text-sm text-muted-foreground").children(spending
            ? "No expenses or refunds recorded for this period."
             : "No cash flow recorded for this period.")
          : [
            h.ul.class("flex flex-wrap gap-x-4 gap-y-2 text-sm").attr("aria-label", "Chart legend").children(
              chart.categories.map((category, index) =>
                h.li.key(category).children(
                  Button(h, {
                    variant: "ghost", size: "sm",
                    class: "aria-pressed:bg-accent aria-pressed:underline",
                    onPress: onFilter(value, category),
                  }).attr("aria-pressed", chart.selected === category ? "true" : "false").children(
                    h.span.class("size-2.5 shrink-0 rounded-sm").attrs({
                      "aria-hidden": "true",
                      style: `background-color:${chart.colors[index]}`,
                    }),
                    spending ? category : `${category}: ${dollars(data.cashFlowTotals.get(category) ?? 0)}`,
                  ),
                ),
              ),
            ),
            chart.hasSegments ? Chart(h, {
              definition: chart.definition,
              ariaLabel: chart.averageLabel ? `${chartTitle}. ${chart.averageLabel}` : chartTitle,
              height: 280,
              renderer: budgetChartMotion,
            }).key(`${value}-${period}`) : h.p.class("text-sm text-muted-foreground").children("No activity for this selection."),
            h.p.class("text-xs text-muted-foreground").children(
              spending
                ? yearly
                  ? "Amounts in CAD, after refunds. The average includes only months with expenses or refunds in the displayed series. Hover or use the arrow keys to explore totals."
                  : "Monthly totals in CAD, after refunds. Hover or use the arrow keys to explore totals."
                 : "Money in includes income, refunds, and investment withdrawals. Spending and investment contributions are shown below zero. Amounts are in CAD.",
            ),
          ],
      ),
    );
  };
  const metrics = [
    { value: "spending", title: "Expenses", cents: data.totalSpending, description: "After refunds" },
    {
      value: "cash-flow",
      title: "Cash Flow",
      cents: data.cashFlowTotals.get("Money in") ?? 0,
      description: `Total money in · Money in: ${dollars(data.totalNetCashFlow)}`,
    },
  ] as const;
  return Tabs(h, {
    key: "budget-metrics",
    props: { value: metric, tabs: metrics.map(({ value }) => ({ value })) },
    onEmit: { Selected: ({ value }) => onSelect(value) },
    view: (tabs) => TabsRoot(h, tabs, { class: "min-w-0" }).children(
      tabs.list(h.div.class(statsCardTabsClasses.list).attr("aria-label", "Budget insights")).children(
        metrics.map(({ value, title, cents, description }) => tabs.tab({
          element: h.button.class(statsCardTabsClasses.tab), value,
        }).children(
          StatsCard(h, {
            key: value,
            props: {
              title,
              value: dollars(cents),
              description,
              variant: "embedded",
            },
          }),
        )),
      ),
       TabsPanel(h, tabs, { value: metric })?.children(
         metric === "spending" ? h.div.class("grid min-w-0 gap-4").children(
           chartPanel("spending"), chartPanel("spending-by-account"),
         ) : chartPanel("cash-flow"),
       ),
      data.unclassified > 0 && h.p.class("text-sm text-muted-foreground").children(
        `${data.unclassified} ${data.unclassified === 1 ? "transaction needs review and is" : "transactions need review and are"} not counted in totals.`,
      ),
    ),
  });
};
