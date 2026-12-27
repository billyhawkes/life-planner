import { AssetStore, getAsset } from "@/services/assets";
import { boundFileBytes, collectFileBytes } from "@krak-stack/registry/file-content";
import { Effect, Schema, Stream } from "effect";
import { HttpApiError } from "effect/http-api";
import { parseBudgetCsv } from "./import";
import { readStatementPdf } from "./pdf";
import { BudgetImportError, BudgetStatementMime, maxBudgetBytes } from "./schema";

const unavailable = () => new HttpApiError.InternalServerError({});
const reject = (message: string) => new BudgetImportError({ message });
export const readBudgetAsset = Effect.fn("Budgets.readAsset")(function* (
  assetId: string,
) {
  const assets = yield* AssetStore;
  const asset = yield* getAsset(assetId).pipe(Effect.mapError(unavailable));
  if (!asset || !Schema.is(BudgetStatementMime)(asset.mimeType))
    return yield* reject("Choose a PDF or CSV from Assets.");
  if (asset.byteSize > maxBudgetBytes)
    return yield* reject("Choose a statement no larger than 5 MB.");
  const hash = asset.checksum.toLowerCase();
  const file = yield* assets.get(assetId).pipe(Effect.mapError(unavailable));
  if (!file) return yield* unavailable();
  const bytes = yield* collectFileBytes(boundFileBytes(
    file.pipe(Stream.mapError(unavailable)),
    maxBudgetBytes,
    () => reject("Choose a statement no larger than 5 MB."),
  ));
  if (asset.mimeType === "application/pdf")
    return { hash, rows: yield* readStatementPdf(bytes) };
  const content = yield* Effect.try({
    try: () => new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    catch: () => reject("Could not read this CSV. Verify that it was saved as UTF-8."),
  });
  return { hash, rows: yield* parseBudgetCsv(content) };
});
