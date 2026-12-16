import { Effect, Schema } from "effect";
import { Digest } from "effect/crypto";
import { Activity, Workflow } from "effect/workflow";
import { Budgets } from "./index";
import { BudgetConfirmation, BudgetImportError, BudgetImportResult, BudgetRow, maxBudgetRows } from "./schema";

class BudgetImportPersistenceError extends Schema.TaggedError<BudgetImportPersistenceError>()(
  "BudgetImportPersistenceError",
  {},
) {}

const ImportError = Schema.Union([BudgetImportError, BudgetImportPersistenceError]);

const ApplyBudgetImportV2 = Workflow.make("ApplyBudgetImportV2", {
  payload: {
    confirmation: BudgetConfirmation,
    sourceRows: Schema.Array(BudgetRow).check(Schema.isMaxLength(maxBudgetRows)),
    selectionHash: Schema.String,
  },
  success: Schema.Struct({ result: BudgetImportResult, selectionHash: Schema.String }),
  error: ImportError,
  idempotencyKey: ({ confirmation }) => `${confirmation.accountId}:${confirmation.confirmationId}`,
});

export const executeBudgetImport = Effect.fn("Budgets.executeImport")(function* (
  confirmation: typeof BudgetConfirmation.Type,
  sourceRows: readonly (typeof BudgetRow.Type)[],
) {
  const digest = yield* Digest.Digest;
  const encoded = Schema.encodeSync(BudgetConfirmation)(confirmation);
  const selectionHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(JSON.stringify(encoded)));
  const completed = yield* ApplyBudgetImportV2.execute({ confirmation, sourceRows, selectionHash });
  if (completed.selectionHash !== selectionHash) {
    return yield* new BudgetImportError({
      message: "This confirmation already saved a different selection. Preview the statement again.",
    });
  }
  return completed.result;
}, Effect.provide(Digest.layerWebCrypto));

export const budgetImportWorkflowLayer = ApplyBudgetImportV2.toLayer(({ confirmation, sourceRows, selectionHash }) =>
  Effect.gen(function* () {
    const budgets = yield* Budgets;
    const result = yield* Activity.make({
      name: "PersistBudgetImportV2",
      success: BudgetImportResult,
      error: ImportError,
      execute: budgets.applyImport(confirmation, sourceRows).pipe(
        Effect.mapError((error) => error._tag === "BudgetImportError" ? error : new BudgetImportPersistenceError()),
      ),
    });
    return { result, selectionHash };
  }),
);
