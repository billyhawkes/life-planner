import type { View } from "effect/ui";
import { AppDef, Message } from "@/planner-model";
import type { PlannerRoute } from "@/router";
import { BudgetImportView } from "@/services/budgets/client/components/import-view";

// Keep intake mounted across navigation so staged statements survive a page change.
export const budgetFlow = AppDef.fragment(
  (h, route: PlannerRoute, today: string, notices: View.Content<typeof Message.Type>) =>
    BudgetImportView(h, {
      key: "budget-flow",
      props: {
        search: route._tag === "budgets" || route._tag === "budgetImport" ? route.search : null,
        currentMonth: today.slice(0, 7),
        review: route._tag === "budgetImport",
        create: h.reads.budget.create,
      },
      slots: { notices: route._tag === "budgets" ? notices : undefined },
      onEmit: {
        Imported: ({ notice }) => Message.BudgetImported({ notice }),
      },
    }),
);
