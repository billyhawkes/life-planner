import { expect, it } from "@effect/vitest";
import type { BudgetRow } from "@/services/budgets/schema";
import { budgetInsights, budgetSummary } from "./summary";

it("keeps transfers, investments, and unclassified rows out of net cash flow", () => {
  const row = (type: typeof BudgetRow.Type.type, cents: number, date = "2026-08-15") =>
    ({ date, type, cents, description: type, categories: ["Software", "Subscription"] });
  expect(budgetSummary([
    row("income", 200_000),
    row("expense", -65_000),
    row("refund", 5_000),
    row("transfer", -20_000),
    row("investment-contribution", -10_000),
    row("investment-withdrawal", 6_000),
    row("unclassified", -400),
    row("expense", -1_000, "2026-07-31"),
  ], "2026-08")).toEqual({
    count: 7, income: 200_000, spending: 60_000, net: 140_000,
    contributions: 10_000, withdrawals: 6_000, unclassified: 1,
  });
});

it("nets refunds by primary category and averages only months with spending activity", () => {
  const row = (date: string, type: typeof BudgetRow.Type.type, cents: number, ...categories: string[]) =>
    ({ date, type, cents, categories, description: type, account: "Credit card" });
  const result = budgetInsights([
    row("2026-01-02", "expense", -8000, "Software", "Subscription"),
    row("2026-01-31", "refund", 2000, "Software"),
    row("2026-01-31", "expense", -3000, "Groceries"),
    row("2026-02-02", "income", 8000),
    row("2026-02-02", "transfer", -2000),
    row("2026-02-02", "investment-contribution", -1000),
    row("2026-02-02", "unclassified", -1000),
    row("2026-03-01", "refund", 1000),
    row("2025-12-31", "expense", -1000, "Dining"),
    row("2027-01-01", "expense", -1000, "Travel"),
  ], "2026");
  expect(result.buckets).toHaveLength(12);
  expect(result.buckets.at(-1)).toBe("2026-12");
  expect(result.spending).toEqual([
    { bucket: "2026-01", category: "Software", cents: 6000 },
    { bucket: "2026-01", category: "Groceries", cents: 3000 },
    { bucket: "2026-03", category: "Uncategorized", cents: -1000 },
  ]);
  expect(result.totalSpending).toBe(8000);
  expect([...result.cashFlowTotals]).toEqual([["Money in", 11000], ["Spending", 11000], ["Investing", 1000]]);
  expect(result.average).toBe(4000);
  expect(budgetInsights([], "2026").average).toBeNull();
});
