import { expect, it } from "@effect/vitest";
import type { BudgetRow } from "@/services/budgets/schema";
import { budgetSummary } from "./summary";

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
