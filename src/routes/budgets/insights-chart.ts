import { Chart, effectcnTheme } from "@krak-stack/registry/charts/html";
import { motionFromZero, springChartMotion } from "@krak-stack/registry/charts/motion";
import { StatsCard, statsCardTabsClasses } from "@krak-stack/registry/stats-card/html";
import { barY, defineChart, ruleY, stack, type ChartControl } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import type { Html } from "effect/ui/html";
import { Tabs } from "effect/ui/kit";
import { TabsPanel, TabsRoot } from "@/components/effectcn/tabs";
import { panelClass } from "@/components/panel";
import { budgetInsights, budgetPeriodIsYear, cashFlowCategories, netCashFlow, type BudgetInsightRow } from "./summary";
import { dollars } from "./table";

const shortMonth = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
const axisDollars = new Intl.NumberFormat("en-CA", {
  style: "currency", currency: "CAD", notation: "compact", maximumFractionDigits: 1,
});
const wholeDollars = new Intl.NumberFormat("en-CA", {
  style: "currency", currency: "CAD", maximumFractionDigits: 0,
});
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
export const budgetPeriodLabel = (period: string) =>
  budgetPeriodIsYear(period) ? `Full year ${period}` : longMonth.format(monthDate(period));

export type BudgetMetric = "spending" | "cash-flow";
type BudgetChartKind = BudgetMetric | "spending-by-account";

const budgetBarMark = "budget-bars";
const budgetChartMotion = motionFromZero(springChartMotion, { markIds: [budgetBarMark] });
const yAxisTicks = { size: 4, padding: 4 };
const yAxisLabelInset = yAxisTicks.size + yAxisTicks.padding;
const badgePaddingX = 2;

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
        fontSize: 10, fontWeight: 600, style: { fill: "var(--background)" },
      },
    ] };
  },
});

const cashFlowColors = new Map([
  ["Money in", "oklch(55% 0.14 155)"],
  ["Spending", "oklch(58% 0.18 30)"],
  ["Investing", "oklch(56% 0.17 300)"],
]);

const cashFlowLabel = (category: string) => category === "Money in" ? "Savings" : category;

export const makeBudgetChart = (data: ReturnType<typeof budgetInsights>, period: string, kind: BudgetChartKind) => {
  const isSpending = kind !== "cash-flow";
  const byAccount = kind === "spending-by-account";
  const yearly = budgetPeriodIsYear(period);
  const { buckets, details } = data;
  const segments = byAccount ? data.spendingByAccount : isSpending ? data.spending : data.cashFlow;
  if (!segments.length) return null;
  const average = isSpending ? data.average : null;
  const averageAmount = average === null ? null : dollars(average);
  const averageLabel = averageAmount === null ? null : `Average ${yearly ? "monthly" : "daily"} expenses: ${averageAmount}`;
  const badgeLabel = average === null ? null : wholeDollars.format(average / 100);
  const badgeWidth = badgeLabel === null ? 0 : badgeLabel.length * 6 + badgePaddingX * 2;
  const categories = isSpending ? [...new Set(segments.map(({ category }) => category))].sort() : cashFlowCategories;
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
    ...(average === null || badgeLabel === null ? {} : {
      margin: { top: 12, left: Math.max(52, badgeWidth + yAxisLabelInset - badgePaddingX + 4) },
      controls: [averageBadge(average, badgeLabel, badgeWidth)],
    }),
    scales: {
      x: {
        // Keep periods with no data in the domain.
        scale: scaleBand<string>().domain(buckets).padding(0.24),
        axis: {
          ticks: {
            values: buckets.filter((_, index) => index % (yearly ? (width < 520 ? 2 : 1) : (width < 520 ? 5 : 2)) === 0),
            format: (bucket: string) => yearly ? shortMonth.format(monthDate(bucket)) : String(Number(bucket.slice(-2))),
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
          title: yearly ? longMonth.format(monthDate(bucket)) : longDate.format(new Date(`${bucket}T00:00:00Z`)),
          rows: isSpending ? [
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
              return { label: cashFlowLabel(category), value: dollars(summary.allocation[category]), ...(color === undefined ? {} : { color }) };
            }),
          ],
        };
      },
    },
  });
  return { definition, categories, colors, averageLabel };
};

const overviewCache = new WeakMap<
  readonly BudgetInsightRow[],
  { period: string; data: ReturnType<typeof budgetInsights>; charts: Record<BudgetChartKind, ReturnType<typeof makeBudgetChart>> }
>();

export const budgetInsightsView = <Msg>(
  h: Html.H<Msg>,
  rows: readonly BudgetInsightRow[],
  period: string,
  metric: BudgetMetric,
  onSelect: (value: string) => Msg | undefined,
) => {
  let entry = overviewCache.get(rows);
  if (entry?.period !== period) {
    const data = budgetInsights(rows, period);
    entry = { period, data, charts: {
      spending: makeBudgetChart(data, period, "spending"),
      "spending-by-account": makeBudgetChart(data, period, "spending-by-account"),
      "cash-flow": makeBudgetChart(data, period, "cash-flow"),
    } };
    overviewCache.set(rows, entry);
  }
  const { data, charts } = entry;
  const unit = budgetPeriodIsYear(period) ? "month" : "day";
  const chartPanel = (value: BudgetChartKind) => {
    const chart = charts[value];
    const spending = value !== "cash-flow";
    const heading = value === "spending-by-account" ? "Spending by account"
      : spending ? "Spending by category" : `Cash flow by ${unit}`;
    const title = `${heading} · ${budgetPeriodLabel(period)}`;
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
                h.li.class("flex items-center gap-2").children(
                  h.span.class("size-2.5 shrink-0 rounded-sm").attrs({
                    "aria-hidden": "true",
                    style: `background-color:${chart.colors[index]}`,
                  }),
                   spending ? category : `${cashFlowLabel(category)}: ${dollars(data.cashFlowTotals.get(category) ?? 0)}`,
                ),
              ),
            ),
            Chart(h, {
              definition: chart.definition,
              ariaLabel: chart.averageLabel ? `${title}. ${chart.averageLabel}` : title,
              height: 280,
              renderer: budgetChartMotion,
            }).key(`${value}-${period}`),
            h.p.class("text-xs text-muted-foreground").children(
              spending
                ? `Amounts in CAD, after refunds. Only ${unit}s with recorded expenses or refunds count toward the average. Hover or use the arrow keys to explore totals.`
                 : "The Savings series shows total money in: income, refunds, and investment withdrawals. Spending and investment contributions are shown below zero. Amounts are in CAD.",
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
      description: `Total money in · Savings: ${dollars(data.totalNetCashFlow)}`,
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
