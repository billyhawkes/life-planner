import { Schema } from "effect";
import { Route } from "effect/ui";
import { navigationPaths } from "../paths";
import { BudgetAccountId, BudgetAssetId } from "@/services/budgets/schema";

export const BudgetTab = Schema.Literals(["overview", "log", "accounts"]);
export const BudgetPeriod = Schema.String.check(Schema.isPattern(/^[1-9]\d{3}(-(0[1-9]|1[0-2]))?$/))
  .annotate({ identifier: "BudgetPeriod" });

export const BudgetSearch = Schema.Struct({
  tab: Schema.optionalKey(BudgetTab),
  month: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/))),
  period: Schema.optionalKey(BudgetPeriod),
}).annotate({ identifier: "BudgetSearch" });

export const BudgetsRoute = Route.make(navigationPaths.budgets, { search: BudgetSearch.fields });
export const BudgetImportSearch = Schema.Struct({
  ...BudgetSearch.fields,
  accountId: Schema.optionalKey(BudgetAccountId),
  assetId: Schema.optionalKey(BudgetAssetId),
}).annotate({ identifier: "BudgetImportSearch" });
export const BudgetImportRoute = Route.make(navigationPaths.budgetImport, { search: BudgetImportSearch.fields });
