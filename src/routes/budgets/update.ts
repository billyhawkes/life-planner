import { Command, Router } from "effect/ui";
import { PlannerRoute } from "@/router";
import { type PlannerUpdates } from "@/app/model";

export const budgetUpdates = {
  CreateBudget: ($, { kind }) =>
    $.evolve({
      openMenu: null,
      budgetCreate: { kind, sequence: ($.model.budgetCreate?.sequence ?? 0) + 1 },
    }),
  BudgetImported: ($, { notice }) => {
    const { route } = $.model;
    const next = $.evolve({ notice, budgetBusy: false });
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
  BudgetBusyChanged: ($, { busy }) => $.evolve({ budgetBusy: busy }),
} satisfies PlannerUpdates;
