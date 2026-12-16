import { Effect, Schema } from "effect";
import { HttpApiClient } from "effect/http-api";
import { Command, Component, Query } from "effect/ui";
import { PlannerHttp } from "@/lib/api-client";
import { BudgetIntakeApi } from "../api.group";
import { BudgetAccount, BudgetAssetRequest, BudgetConfirmation, BudgetImportResult, BudgetPreview, BudgetTransaction, NewBudgetAccount, UpdateBudgetAccountRequest } from "../schema";

const intakeClient = HttpApiClient.make(BudgetIntakeApi);

export class BudgetQuery extends Query.Service<BudgetQuery>()("BudgetQuery", {
  args: {},
  success: Schema.Array(BudgetTransaction),
  error: Schema.String,
  staleTime: "30 seconds",
}) {
  static readonly live = this.toLayer(Effect.map(PlannerHttp, ({ budgets }) => () =>
    budgets.listTransactions().pipe(Effect.mapError(() => "Could not load transactions.")),
  ));
}

export class BudgetAccounts extends Query.Service<BudgetAccounts>()("BudgetAccounts", {
  args: {},
  success: Schema.Array(BudgetAccount),
  error: Schema.String,
  staleTime: "30 seconds",
}) {
  static readonly live = this.toLayer(Effect.map(PlannerHttp, ({ budgets }) => () =>
    budgets.listAccounts().pipe(Effect.mapError(() => "Could not load budget accounts.")),
  ));
}

export class CreateBudgetAccount extends Command.Service<CreateBudgetAccount>()("CreateBudgetAccount", {
  args: NewBudgetAccount.fields,
  success: BudgetAccount,
  error: Schema.String,
  invalidates: () => [BudgetAccounts],
}) {
  static readonly live = this.toLayer(Effect.map(PlannerHttp, ({ budgets }) => (payload) =>
    budgets.createAccount({ payload }).pipe(Effect.mapError((error) => error._tag === "BudgetImportError"
      ? error.message : "Could not save the account. Try again.")),
  ));
}

export class UpdateBudgetAccount extends Command.Service<UpdateBudgetAccount>()("UpdateBudgetAccount", {
  args: UpdateBudgetAccountRequest.fields,
  success: BudgetAccount,
  error: Schema.String,
  invalidates: () => [BudgetAccounts, BudgetQuery],
  optimistic: ({ accountId, details }) => [BudgetAccounts.patch({}, (accounts) =>
    accounts.map((account) => account.id === accountId ? { ...account, ...details } : account),
  )],
}) {
  static readonly live = this.toLayer(Effect.map(PlannerHttp, ({ budgets }) => ({ accountId, details }) =>
    budgets.updateAccount({ params: { accountId }, payload: details }).pipe(Effect.mapError((error) =>
      error._tag === "BudgetImportError" ? error.message
        : error._tag === "NotFound" ? "This account no longer exists."
          : "Could not save the account. Try again.")),
  ));
}

export const RefreshBudgets = Command.make("RefreshBudgets", {}, () =>
  BudgetQuery.invalidate().pipe(Effect.as(Component.noop)),
);

export class PreviewBudget extends Command.Service<PreviewBudget>()("PreviewBudget", {
  args: BudgetAssetRequest.fields,
  success: BudgetPreview,
  error: Schema.String,
}) {
  static readonly live = this.toLayer(Effect.map(intakeClient, ({ budgetIntake }) => (payload) =>
    budgetIntake.previewStatement({ payload }).pipe(
      Effect.mapError((error) => error._tag === "BudgetImportError"
        ? error.message : "Could not read the statement. Check the file and try again."),
    ),
  ));
}

export class ImportBudget extends Command.Service<ImportBudget>()("ImportBudget", {
  args: BudgetConfirmation.fields,
  success: BudgetImportResult,
  error: Schema.String,
  invalidates: () => [BudgetQuery],
}) {
  static readonly live = this.toLayer(Effect.map(intakeClient, ({ budgetIntake }) => (payload) =>
    budgetIntake.applyImport({ payload }).pipe(Effect.mapError((error) => error._tag === "BudgetImportError"
      ? error.message : "Could not save the import. Try again.")),
  ));
}
