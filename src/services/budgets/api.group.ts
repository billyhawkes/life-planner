import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/http-api";
import {
  BudgetAccount, BudgetAssetRequest, BudgetConfirmation, BudgetImportError, BudgetImportResult, BudgetPreview, BudgetTransaction,
  NewBudgetAccount, UpdateBudgetAccountRequest,
} from "./schema";

export const BudgetsApiGroup = HttpApiGroup.make("budgets")
  .add(HttpApiEndpoint.get("listTransactions", "/api/budgets/transactions", {
    success: Schema.Array(BudgetTransaction),
    error: HttpApiError.InternalServerError,
  }))
  .add(HttpApiEndpoint.get("listAccounts", "/api/budgets/accounts", {
    success: Schema.Array(BudgetAccount),
    error: HttpApiError.InternalServerError,
  }))
  .add(HttpApiEndpoint.post("createAccount", "/api/budgets/accounts", {
    payload: NewBudgetAccount,
    success: BudgetAccount,
    error: [BudgetImportError, HttpApiError.InternalServerError],
  }))
  .add(HttpApiEndpoint.put("updateAccount", "/api/budgets/accounts/:accountId", {
    params: Schema.Struct({ accountId: UpdateBudgetAccountRequest.fields.accountId }),
    payload: NewBudgetAccount,
    success: BudgetAccount,
    error: [BudgetImportError, HttpApiError.NotFound, HttpApiError.InternalServerError],
  }))
  .annotate(OpenApi.Exclude, true);

const BudgetIntakeGroup = HttpApiGroup.make("budgetIntake")
  .add(HttpApiEndpoint.post("previewStatement", "/api/budgets/import/preview", {
    payload: BudgetAssetRequest,
    success: BudgetPreview,
    error: [BudgetImportError, HttpApiError.InternalServerError],
  }))
  .add(HttpApiEndpoint.post("applyImport", "/api/budgets/import", {
    payload: BudgetConfirmation,
    success: BudgetImportResult,
    error: [BudgetImportError, HttpApiError.InternalServerError],
  }));

export const BudgetIntakeApi = HttpApi.make("BudgetIntakeApi").add(BudgetIntakeGroup);
