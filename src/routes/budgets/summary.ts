import type { BudgetRow, BudgetTransaction } from "@/services/budgets/schema";

export type BudgetInsightRow = typeof BudgetRow.Type & Pick<BudgetTransaction, "account">;

const summarize = (rows: readonly (typeof BudgetRow.Type)[]) => {
  let income = 0;
  let spending = 0;
  let contributions = 0;
  let withdrawals = 0;
  let unclassified = 0;
  let count = 0;
  for (const row of rows) {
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

export const budgetSummary = (rows: readonly (typeof BudgetRow.Type)[], month: string) =>
  summarize(rows.filter((row) => row.date.slice(0, 7) === month));

const monthsOfYear = (year: string) =>
  Array.from({ length: 12 }, (_, index) =>
    `${year}-${String(index + 1).padStart(2, "0")}`,
  );

export const budgetPeriodIsYear = (period: string) => period.length === 4;

export const budgetPeriodOptions = (rows: readonly (typeof BudgetRow.Type)[], currentMonth: string, selected: string) => {
  const years = [...new Set([currentMonth, selected, ...rows.map(({ date }) => date)]
    .map((date) => date.slice(0, 4)))].sort().reverse();
  return years.flatMap((year) => [year, ...monthsOfYear(year).reverse()]);
};

const daysOfMonth = (month: string) => {
  const end = new Date(`${month}-01T00:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return Array.from({ length: end.getUTCDate() }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, "0")}`,
  );
};

export const cashFlowCategories = ["Money in", "Spending", "Investing"] as const;

export const netCashFlow = (allocation: Record<(typeof cashFlowCategories)[number], number>) =>
  allocation["Money in"] - allocation.Spending - allocation.Investing;

export const budgetInsights = (rows: readonly BudgetInsightRow[], period: string) => {
  const yearly = budgetPeriodIsYear(period);
  const buckets = yearly ? monthsOfYear(period) : daysOfMonth(period);
  const groups = new Map(buckets.map((bucket) => [bucket, new Array<BudgetInsightRow>()]));
  for (const row of rows) {
    groups.get(yearly ? row.date.slice(0, 7) : row.date)?.push(row);
  }
  const details = new Map([...groups].map(([bucket, entries]) => {
    const categories = new Map<string, number>();
    const accounts = new Map<string, number>();
    let expenses = 0;
    let refunds = 0;
    for (const row of entries) {
      if (row.type !== "expense" && row.type !== "refund") continue;
      if (row.type === "expense") expenses -= row.cents;
      else refunds += row.cents;
      // Assign each transaction to its primary category to avoid counting it twice.
      const category = row.categories[0] ?? "Uncategorized";
      categories.set(category, (categories.get(category) ?? 0) - row.cents);
      accounts.set(row.account, (accounts.get(row.account) ?? 0) - row.cents);
    }
    const summary = summarize(entries);
    const moneyIn = summary.income + refunds + summary.withdrawals;
    return [bucket, {
      ...summary,
      categories,
      accounts,
      allocation: {
        "Money in": moneyIn,
        Spending: expenses,
        Investing: summary.contributions,
      },
    }];
  }));
  const spendingSegments = (group: "categories" | "accounts") => [...details].flatMap(([bucket, summary]) =>
    [...summary[group]].map(([category, cents]) => ({ bucket, category, cents })));
  const cashFlow = [...details].flatMap(([bucket, { allocation }]) =>
    cashFlowCategories.flatMap((category) => allocation[category] > 0
      ? [{ bucket, category, cents: category === "Money in" ? allocation[category] : -allocation[category] }]
      : []));
  const cashFlowTotals = new Map<string, number>(cashFlowCategories.map((category) => [
    category, [...details.values()].reduce((sum, { allocation }) => sum + allocation[category], 0),
  ]));
  const totalSpending = [...details.values()].reduce((sum, { spending }) => sum + spending, 0);
  const recordedBuckets = [...details.values()].filter(({ categories }) => categories.size > 0).length;
  return {
    buckets, details, spending: spendingSegments("categories"), spendingByAccount: spendingSegments("accounts"),
    cashFlow, totalSpending,
    cashFlowTotals,
    totalNetCashFlow: [...details.values()].reduce((sum, { allocation }) => sum + netCashFlow(allocation), 0),
    unclassified: [...details.values()].reduce((sum, bucket) => sum + bucket.unclassified, 0),
    average: recordedBuckets > 0 ? totalSpending / recordedBuckets : null,
  };
};
