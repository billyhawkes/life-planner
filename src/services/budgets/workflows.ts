import { Effect, Exit, Option, Schema } from "effect";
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

export const executeBudgetImport = Effect.fn("Budgets.executeImport")(function* <E, R>(
  confirmation: typeof BudgetConfirmation.Type,
  readSourceRows: Effect.Effect<readonly (typeof BudgetRow.Type)[], E, R>,
) {
  const digest = yield* Digest.Digest;
  const encoded = Schema.encodeSync(BudgetConfirmation)(confirmation);
  const selectionHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(JSON.stringify(encoded)));
  // The execution ID only depends on the confirmation, so look up a saved receipt before reading the asset.
  const executionId = yield* ApplyBudgetImportV2.executionId({ confirmation, sourceRows: [], selectionHash });
  const previous = yield* ApplyBudgetImportV2.poll(executionId);
  const completed = Option.isSome(previous) && previous.value._tag === "Complete" && Exit.isSuccess(previous.value.exit)
    ? previous.value.exit.value
    : yield* ApplyBudgetImportV2.execute({ confirmation, sourceRows: yield* readSourceRows, selectionHash });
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
