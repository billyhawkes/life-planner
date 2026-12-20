import { Assets } from "@krak-stack/registry/assets";
import { boundFileBytes, collectFileBytes } from "@krak-stack/registry/file-content";
import { Effect, Schema, Stream } from "effect";
import { HttpApiError } from "effect/http-api";
import { parseBudgetCsv } from "./import";
import { readStatementPdf } from "./pdf";
import { BudgetImportError, BudgetStatementMime, maxBudgetBytes } from "./schema";

const unavailable = () => new HttpApiError.InternalServerError({});
const reject = (message: string) => new BudgetImportError({ message });
export const readBudgetAsset = Effect.fn("Budgets.readAsset")(function* (
  input: { organizationId: string; assetId: string },
) {
  const assets = yield* Assets;
  const items = yield* assets.list({ organizationId: input.organizationId }).pipe(Effect.mapError(unavailable));
  const asset = items.find(({ id }) => id === input.assetId);
  if (!asset || !Schema.is(BudgetStatementMime)(asset.mimeType))
    return yield* reject("Choose a PDF or CSV from Assets.");
  if (asset.byteSize > maxBudgetBytes)
    return yield* reject("Choose a statement no larger than 5 MB.");
  const hash = asset.checksum.toLowerCase();
  const { body } = yield* assets.downloadAttachment(input).pipe(Effect.mapError(unavailable));
  const bytes = yield* collectFileBytes(boundFileBytes(
    Stream.fromReadableStream({ evaluate: () => body, onError: unavailable }),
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
