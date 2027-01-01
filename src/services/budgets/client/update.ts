import { BudgetIntake } from "@/services/budgets/client/intake";
import { Command, Router } from "effect/ui";
import { PlannerRoute } from "@/router";
import { type PlannerUpdates } from "@/planner-model";

export const budgetUpdates = {
  CreateBudget: ($, message) => $.evolve({ openMenu: null, palette: null }).send(BudgetIntake, message),
  BudgetImported: ($, { notice }) => {
    const { route } = $.model;
    const next = $.evolve({ notice });
    if (route._tag !== "budgetImport") return next;
    const { month } = route.search;
    return next.run(
      Router.replace(
        PlannerRoute,
        PlannerRoute.budgets({
          search: { tab: "log", ...(month === undefined ? {} : { month }) },
        }),
      ).pipe(Command.asNoop),
    );
  },
} satisfies PlannerUpdates;
