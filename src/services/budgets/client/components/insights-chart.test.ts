import { expect, it } from "@effect/vitest";
import type { SceneNode } from "@tanstack/charts";
import { createChartRuntime } from "@tanstack/charts/runtime";
import { test, vi } from "vitest";
import { makeBudgetChart } from "./insights-chart";
import { budgetInsights, type BudgetInsightRow } from "@/services/budgets/client/summary";

const findNode = (nodes: readonly SceneNode[], key: string): SceneNode | undefined => {
  for (const node of nodes) {
    if (node.key === key) return node;
    if (node.kind === "group") {
      const child = findNode(node.children, key);
      if (child) return child;
    }
  }
};

test.each([320, 640])("renders the year with a single month of expenses at %ipx", (width) => {
  const chart = makeBudgetChart(budgetInsights([{
    date: "2026-11-08", description: "Coffee", cents: -450,
    type: "expense", categories: ["Dining"], account: "Credit card",
  }], "2026"), "2026", "spending");
  if (!chart) throw new Error("Expected a chart for the November expense");

  const scene = createChartRuntime().render(chart.definition, { width, height: 280 });
  expect(scene.chart.width).toBeGreaterThan(0);
  expect(scene.scales.x.domain).toHaveLength(12);
  expect(scene.scales.x.ticks.every(({ position }) => Number.isFinite(position))).toBe(true);
  expect(scene.points.map(({ datum }) => datum)).toEqual([
    { bucket: "2026-11", category: "Dining", cents: 450 },
  ]);
  const badge = findNode(scene.nodes, "average-expenses-badge");
  if (badge?.kind !== "rect") throw new Error("Expected a badge in the y-axis gutter");
  expect(badge.x).toBeGreaterThanOrEqual(0);
  expect(badge.x + badge.width).toBeLessThan(scene.chart.x);
  expect(badge.y).toBeGreaterThanOrEqual(0);
  const tick = findNode(scene.nodes, "y-tick-label:number:0");
  if (tick?.kind !== "label") throw new Error("Expected a y-axis tick label");
  expect(findNode(scene.nodes, "average-expenses-label")).toMatchObject({
    text: "$5",
    x: tick.x,
    anchor: tick.anchor,
    y: scene.scales.y.map(450) + 1,
  });
  expect(badge.y + badge.height / 2).toBe(scene.scales.y.map(450));
  expect(chart.averageLabel).toBe("Average monthly expenses: $4.50");
});

test.each([
  { cents: -63_335, text: "$633", glyphWidth: 27 },
  { cents: -1_234_500, text: "$12,345", glyphWidth: 45 },
])("keeps $text entirely inside the average badge on a narrow chart", ({ cents, text, glyphWidth }) => {
  const chart = makeBudgetChart(budgetInsights([{
    date: "2026-11-08", description: "Expense", cents,
    type: "expense", categories: ["Dining"], account: "Credit card",
  }], "2026"), "2026", "spending");
  if (!chart) throw new Error("Expected an expenses chart");

  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  const badge = findNode(scene.nodes, "average-expenses-badge");
  const label = findNode(scene.nodes, "average-expenses-label");
  if (badge?.kind !== "rect" || label?.kind !== "label") throw new Error("Expected an average badge");
  expect(label.text).toBe(text);
  expect(label.x - glyphWidth - badge.x).toBeGreaterThanOrEqual(4);
  expect(badge.x + badge.width - label.x).toBeGreaterThanOrEqual(4);
  expect(badge.x).toBeGreaterThanOrEqual(4);
  expect(badge.x + badge.width).toBeLessThan(scene.chart.x);
});

it("uses measured text bounds rather than the number of characters", () => {
  const measureText = vi.fn((text: string) => ({
    width: text === "$111" ? 18 : 26,
    actualBoundingBoxLeft: text === "$111" ? 19.5 : 26,
  }));
  const context = { font: "", textAlign: "", measureText };
  vi.stubGlobal("document", {
    body: {},
    defaultView: { getComputedStyle: () => ({ fontFamily: "Inter, sans-serif" }) },
    createElement: () => ({ getContext: () => context }),
  });
  try {
    const widthFor = (cents: number) => {
      const chart = makeBudgetChart(budgetInsights([{
        date: "2026-11-08", description: "Expense", cents,
        type: "expense", categories: ["Dining"], account: "Credit card",
      }], "2026"), "2026", "spending");
      if (!chart) throw new Error("Expected an expenses chart");
      const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
      const badge = findNode(scene.nodes, "average-expenses-badge");
      return badge?.kind === "rect" ? badge.width : undefined;
    };
    expect(widthFor(-11_100)).toBe(28);
    expect(widthFor(-88_800)).toBe(34);
    expect(context.font).toBe("600 10px Inter, sans-serif");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("shows one total for the selected month, with no average", () => {
  const period = "2026-11";
  const data = budgetInsights([
    { date: "2026-11-08", description: "Coffee", cents: -500, type: "expense", categories: ["Dining"], account: "Credit card" },
    { date: "2026-11-09", description: "Coffee", cents: -300, type: "expense", categories: ["Dining"], account: "Credit card" },
  ], period);
  const chart = makeBudgetChart(data, period, "spending");
  if (!chart) throw new Error("Expected a chart for the November expense");
  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  expect(scene.scales.x.domain).toEqual([period]);
  expect(scene.points.map(({ datum }) => datum)).toEqual([{ bucket: period, category: "Dining", cents: 800 }]);
  expect(findNode(scene.nodes, "average-expenses-badge")).toBeUndefined();
  expect(chart.averageLabel).toBeNull();
});

it("filters the plotted series and its average without changing legend items or colors", () => {
  const period = "2026";
  const row = (date: string, category: string, cents: number): BudgetInsightRow =>
    ({ date, description: category, cents, type: "expense", categories: [category], account: category });
  const data = budgetInsights([
    row("2026-01-02", "Dining", -800),
    row("2026-01-05", "Travel", -500),
    row("2026-02-09", "Travel", -300),
    row("2026-03-01", "Travel", -100),
  ], period);
  const all = makeBudgetChart(data, period, "spending");
  const filtered = makeBudgetChart(data, period, "spending", "Dining");
  if (!all || !filtered) throw new Error("Expected spending charts");
  const scene = createChartRuntime().render(filtered.definition, { width: 640, height: 280 });
  expect(scene.points.map(({ datum }) => datum)).toEqual([{ bucket: "2026-01", category: "Dining", cents: 800 }]);
  expect(filtered.categories).toEqual(all.categories);
  expect(filtered.colors).toEqual(all.colors);
  expect(filtered.averageLabel).toBe("Average monthly expenses: $8.00");
});

it("plots net expenses by account, including accounts with only refunds", () => {
  const period = "2026-11";
  const row = (account: string, type: BudgetInsightRow["type"], cents: number, date = "2026-11-08") =>
    ({ account, date, type, cents, description: type, categories: ["Dining", "Coffee"] });
  const data = budgetInsights([
    row("Credit card", "expense", -500),
    row("Credit card", "refund", 100),
    row("Chequing", "expense", -300),
    row("Travel card", "refund", 50),
    row("Savings", "transfer", -1000),
    row("Savings", "expense", -1000, "2026-12-08"),
  ], period);
  const chart = makeBudgetChart(data, period, "spending-by-account");
  if (!chart) throw new Error("Expected a spending by account chart");
  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  expect(scene.points.map(({ datum }) => datum)).toEqual([
    { bucket: period, category: "Credit card", cents: 400 },
    { bucket: period, category: "Chequing", cents: 300 },
    { bucket: period, category: "Travel card", cents: -50 },
  ]);
  expect(scene.scales.y.domain[0]).toBeLessThan(0);
  expect(chart.averageLabel).toBeNull();
  expect(makeBudgetChart(budgetInsights([], period), period, "spending-by-account")).toBeNull();
});

it("renders monthly spending and investing separately from money in", () => {
  const period = "2024-02";
  const row = (date: string, type: BudgetInsightRow["type"], cents: number) =>
    ({ date, type, cents, description: type, categories: [], account: "Credit card" });
  const data = budgetInsights([
    row("2024-02-01", "income", 5000),
    row("2024-02-29", "refund", 100),
    row("2024-02-29", "expense", -450),
    row("2024-02-29", "investment-contribution", -1250),
    row("2024-02-29", "investment-withdrawal", 500),
    row("2024-02-29", "transfer", 2500),
    row("2024-03-01", "income", 2500),
  ], period);
  const chart = makeBudgetChart(data, period, "cash-flow");
  if (!chart) throw new Error("Expected a cash flow chart");
  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  expect(scene.scales.x.domain).toEqual([period]);
  expect(scene.scales.x.ticks.every(({ position }) => Number.isFinite(position))).toBe(true);
  expect(findNode(scene.nodes, "average-expenses-badge")).toBeUndefined();
  expect(scene.points.map(({ datum }) => datum)).toEqual([
    { bucket: period, category: "Money in", cents: 5600 },
    { bucket: period, category: "Spending", cents: -450 },
    { bucket: period, category: "Investing", cents: -1250 },
  ]);
  expect([...data.cashFlowTotals]).toEqual([["Money in", 5600], ["Spending", 450], ["Investing", 1250]]);
  expect(data.totalSpending).toBe(350);
});
