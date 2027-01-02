import { Context, Effect, Layer, Schema } from "effect";
import { HttpApiClient } from "effect/http-api";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { BudgetIntakeApi } from "../api.group";
import { UpdateBudgetAccountRequest } from "../schema";

export const BudgetCreateKind = Schema.Literals(["statement", "account"]);
export const BudgetCreateRequest = Schema.Struct({ kind: BudgetCreateKind, sequence: Schema.Finite });

class BudgetIntakeHttp extends Context.Service<BudgetIntakeHttp, HttpApiClient.ForApi<typeof BudgetIntakeApi>>()(
  "BudgetIntakeHttp",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(BudgetIntakeApi));
}

const budgets = { api: LifePlannerApi, client: LifePlannerApiClient, group: "budgets" } as const;
const intake = { api: BudgetIntakeApi, client: BudgetIntakeHttp, group: "budgetIntake" } as const;

export class BudgetQuery extends UiHttpApi.QueryService<BudgetQuery>()("BudgetQuery", {
  ...budgets, endpoint: "listTransactions",
  staleTime: "30 seconds",
}) {}

export class BudgetAccounts extends UiHttpApi.QueryService<BudgetAccounts>()("BudgetAccounts", {
  ...budgets, endpoint: "listAccounts",
  staleTime: "30 seconds",
}) {}

export class CreateBudgetAccount extends UiHttpApi.CommandService<CreateBudgetAccount>()("CreateBudgetAccount", {
  ...budgets, endpoint: "createAccount",
  invalidates: () => [BudgetAccounts],
  optimistic: ({ payload }) => {
    const account = { ...payload, id: crypto.randomUUID() };
    return [BudgetAccounts.patch({}, (accounts) => [...accounts, account])];
  },
}) {}

export class UpdateBudgetAccount extends UiHttpApi.CommandService<UpdateBudgetAccount>()("UpdateBudgetAccount", {
  ...budgets, endpoint: "updateAccount",
  args: UpdateBudgetAccountRequest.fields,
  request: ({ accountId, details }) => ({ params: { accountId }, payload: details }),
  invalidates: () => [BudgetAccounts, BudgetQuery],
  optimistic: ({ accountId, details }) => [BudgetAccounts.patch({}, (accounts) =>
    accounts.map((account) => account.id === accountId ? { ...account, ...details } : account),
  )],
}) {}

export const RefreshBudgets = Command.make("RefreshBudgets", {}, () =>
  BudgetQuery.invalidate().pipe(Effect.as(Component.noop)),
);

export const RetryBudgetAccounts = Command.make("RetryBudgetAccounts", {}, () =>
  BudgetAccounts.invalidate({}).pipe(Effect.as(Component.noop)),
);

export const budgetClientLayer = Layer.mergeAll(
  BudgetQuery.layer, BudgetAccounts.layer, CreateBudgetAccount.layer, UpdateBudgetAccount.layer,
);

export class PreviewBudget extends UiHttpApi.CommandService<PreviewBudget>()("PreviewBudget", {
  ...intake, endpoint: "previewStatement",
}) {}

export class ImportBudget extends UiHttpApi.CommandService<ImportBudget>()("ImportBudget", {
  ...intake, endpoint: "applyImport",
  invalidates: () => [BudgetQuery],
}) {}

export const BudgetIntakeLive = Layer.merge(PreviewBudget.layer, ImportBudget.layer).pipe(
  Layer.provide(BudgetIntakeHttp.layer),
);
