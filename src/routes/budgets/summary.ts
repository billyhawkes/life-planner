import type { BudgetRow } from "@/services/budgets/schema";

export const budgetSummary = (rows: readonly (typeof BudgetRow.Type)[], month: string) => {
  let income = 0;
  let spending = 0;
  let contributions = 0;
  let withdrawals = 0;
  let unclassified = 0;
  let count = 0;
  for (const row of rows) {
    if (row.date.slice(0, 7) !== month) continue;
    count++;
    switch (row.type) {
      case "income": income += row.cents; break;
      case "expense":
      case "refund": spending -= row.cents; break;
      case "investment-contribution": contributions -= row.cents; break;
      case "investment-withdrawal": withdrawals += row.cents; break;
      case "unclassified": unclassified++; break;
    }
  }
  return { count, income, spending, net: income - spending, contributions, withdrawals, unclassified };
};
