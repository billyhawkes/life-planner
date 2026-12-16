import { CurrentActor } from "@krak-stack/registry/access";
import { Effect, Layer, Option } from "effect";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { AppApi } from "@/api";
import { BudgetIntakeApi } from "./api.group";
import { readBudgetAsset } from "./asset";
import { budgetRowKey, Budgets } from "./index";
import { BudgetImportError } from "./schema";

const unavailable = () => new HttpApiError.InternalServerError({});
const duplicateAccount = () => new BudgetImportError({ message: "An account with that name already exists." });

export const budgetsHandler = HttpApiBuilder.group(AppApi, "budgets", (handlers) =>
  handlers
    .handle("listTransactions", () =>
      Effect.flatMap(Budgets, (service) => service.list({})).pipe(Effect.mapError(unavailable)),
    )
    .handle("listAccounts", () =>
      Effect.flatMap(Budgets, (service) => service.listAccounts({})).pipe(Effect.mapError(unavailable)),
    )
    .handle("createAccount", ({ payload }) => Effect.gen(function* () {
      const service = yield* Budgets;
      const account = yield* service.createAccount(payload).pipe(Effect.mapError(unavailable));
      if (Option.isNone(account)) return yield* duplicateAccount();
      return account.value;
    }))
    .handle("updateAccount", ({ params, payload }) => Effect.gen(function* () {
      const service = yield* Budgets;
      const account = yield* service.updateAccount({ ...params, details: payload }).pipe(
        Effect.mapError((error) => error._tag === "SqlError" && error.reason._tag === "UniqueViolation"
          ? duplicateAccount() : unavailable()),
      );
      if (Option.isNone(account)) return yield* new HttpApiError.NotFound({});
      return account.value;
    })),
);

const intakeHandler = HttpApiBuilder.group(BudgetIntakeApi, "budgetIntake", (handlers) =>
  handlers
    .handle("previewStatement", ({ payload }) => Effect.gen(function* () {
      const service = yield* Budgets;
      const { organizationId } = yield* CurrentActor;
      if (organizationId === null) return yield* unavailable();
      const statement = yield* readBudgetAsset({ organizationId, assetId: payload.assetId });
      const preview = yield* service.preview({ ...statement, ...payload }).pipe(
        Effect.mapError((error) => error._tag === "BudgetImportError" ? error : unavailable()),
      );
      return { ...preview, assetId: payload.assetId };
    }))
    .handle("applyImport", ({ payload }) => Effect.gen(function* () {
      const service = yield* Budgets;
      const { organizationId } = yield* CurrentActor;
      if (organizationId === null) return yield* unavailable();
      const statement = yield* readBudgetAsset({ organizationId, assetId: payload.assetId });
      if (statement.hash !== payload.hash)
        return yield* new BudgetImportError({ message: "The asset changed. Preview it again before importing." });
      const permitted = new Map<string, number>();
      for (const row of statement.rows) {
        const key = budgetRowKey(row);
        permitted.set(key, (permitted.get(key) ?? 0) + 1);
      }
      for (const row of payload.rows) {
        const key = budgetRowKey(row);
        const count = permitted.get(key) ?? 0;
        if (count === 0)
          return yield* new BudgetImportError({ message: "Selected transactions no longer match the asset. Preview it again." });
        permitted.set(key, count - 1);
      }
      return yield* service.applyImport(payload).pipe(
        Effect.mapError((error) => error._tag === "BudgetImportError" ? error : unavailable()),
      );
    })),
);

export const budgetIntakeRoutes = HttpApiBuilder.layer(BudgetIntakeApi).pipe(Layer.provide(intakeHandler));
