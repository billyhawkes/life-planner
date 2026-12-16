import { expect, it } from "@effect/vitest";
import type { SceneNode } from "@tanstack/charts";
import { createChartRuntime } from "@tanstack/charts/runtime";
import { makeBudgetChart } from "./insights-chart";
import { budgetInsights } from "./summary";

const findNode = (nodes: readonly SceneNode[], key: string): SceneNode | undefined => {
  for (const node of nodes) {
    if (node.key === key) return node;
    if (node.kind === "group") {
      const child = findNode(node.children, key);
      if (child) return child;
    }
  }
};

it.each([320, 640])("renders the year with a single month of expenses at %ipx", (width) => {
  const chart = makeBudgetChart(budgetInsights([{
    date: "2026-11-08", description: "Coffee", cents: -450,
    type: "expense", categories: ["Dining"],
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

it("labels the daily average in the monthly view", () => {
  const period = "2026-11";
  const data = budgetInsights([
    { date: "2026-11-08", description: "Coffee", cents: -500, type: "expense", categories: ["Dining"] },
    { date: "2026-11-09", description: "Coffee", cents: -300, type: "expense", categories: ["Dining"] },
  ], period);
  const chart = makeBudgetChart(data, period, "spending");
  if (!chart) throw new Error("Expected a chart for the November expense");
  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  const y = scene.scales.y.map(400);
  expect(findNode(scene.nodes, "y-tick-label:number:400")).toMatchObject({ y });
  expect(findNode(scene.nodes, "average-expenses-label")).toMatchObject({ text: "$4", y: y + 1 });
  expect(scene.nodes.findIndex(({ key }) => key === "average-expenses-badge"))
    .toBeGreaterThan(scene.nodes.findIndex(({ key }) => key === "axes"));
  expect(chart.averageLabel).toBe("Average daily expenses: $4.00");
});

it("renders spending and investing separately from money in, even on the same day", () => {
  const period = "2024-02";
  const data = budgetInsights([
    { date: "2024-02-01", description: "Pay", cents: 5000, type: "income", categories: [] },
    { date: "2024-02-29", description: "Refund", cents: 100, type: "refund", categories: [] },
    { date: "2024-02-29", description: "Coffee", cents: -450, type: "expense", categories: [] },
    { date: "2024-02-29", description: "Contribution", cents: -1250, type: "investment-contribution", categories: [] },
    { date: "2024-02-29", description: "Withdrawal", cents: 500, type: "investment-withdrawal", categories: [] },
    { date: "2024-02-29", description: "Transfer", cents: 2500, type: "transfer", categories: [] },
    { date: "2024-03-01", description: "Pay", cents: 2500, type: "income", categories: [] },
  ], period);
  const chart = makeBudgetChart(data, period, "cash-flow");
  if (!chart) throw new Error("Expected a cash flow chart");
  const scene = createChartRuntime().render(chart.definition, { width: 320, height: 280 });
  expect(scene.scales.x.domain).toHaveLength(29);
  expect(scene.scales.x.ticks.every(({ position }) => Number.isFinite(position))).toBe(true);
  expect(findNode(scene.nodes, "average-expenses-badge")).toBeUndefined();
  expect(scene.points.map(({ datum }) => datum)).toEqual([
    { bucket: "2024-02-01", category: "Money in", cents: 5000 },
    { bucket: "2024-02-29", category: "Money in", cents: 600 },
    { bucket: "2024-02-29", category: "Spending", cents: -450 },
    { bucket: "2024-02-29", category: "Investing", cents: -1250 },
  ]);
  expect([...data.cashFlowTotals]).toEqual([["Money in", 5600], ["Spending", 450], ["Investing", 1250]]);
  expect(data.totalSpending).toBe(350);
});
