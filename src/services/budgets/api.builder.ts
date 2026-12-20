import { CurrentActor } from "@krak-stack/registry/access";
import { Effect, Layer, Option } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { LifePlannerApi } from "@/api";
import { BudgetIntakeApi } from "./api.group";
import { readBudgetAsset } from "./asset";
import { budgetRowKey, Budgets } from "./index";
import { BudgetImportError } from "./schema";
import { executeBudgetImport } from "./workflows";

const unavailable = () => new HttpApiError.InternalServerError({});
const duplicateAccount = () => new BudgetImportError({ message: "An account with that name already exists." });

export const budgetsHandler = HttpApiBuilder.group(LifePlannerApi, "budgets", (handlers) =>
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
      const preview = yield* service.preview({ ...statement, accountId: payload.accountId }).pipe(
        Effect.mapError((error) => error._tag === "BudgetImportError" ? error : unavailable()),
      );
      const random = yield* SecureRandom.SecureRandom.pipe(
        Effect.provide(SecureRandom.layerWebCrypto),
      );
      const confirmationId = yield* random.uuidV4();
      return { ...preview, confirmationId, assetId: payload.assetId };
    }))
    .handle("applyImport", ({ payload }) => Effect.gen(function* () {
      const { organizationId } = yield* CurrentActor;
      if (organizationId === null) return yield* unavailable();
      const readSourceRows = Effect.gen(function* () {
        const statement = yield* readBudgetAsset({ organizationId, assetId: payload.assetId });
        if (statement.hash !== payload.hash)
          return yield* new BudgetImportError({ message: "The asset changed. Preview it again before importing." });
        const selected = new Set<number>();
        for (const row of payload.rows) {
          const original = statement.rows[row.sourceIndex];
          if (!original || selected.has(row.sourceIndex) || budgetRowKey(original) !== budgetRowKey(row))
            return yield* new BudgetImportError({ message: "Selected transactions no longer match the asset. Preview it again." });
          selected.add(row.sourceIndex);
        }
        return statement.rows;
      });
      return yield* executeBudgetImport(payload, readSourceRows).pipe(
        Effect.mapError((error) => error._tag === "BudgetImportError" ? error : unavailable()),
      );
    })),
);

export const budgetIntakeRoutes = HttpApiBuilder.layer(BudgetIntakeApi).pipe(Layer.provide(intakeHandler));
