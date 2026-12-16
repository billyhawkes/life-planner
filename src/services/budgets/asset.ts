import { Assets } from "@krak-stack/registry/assets";
import { Effect, Schema } from "effect";
import { HttpApiError } from "effect/http-api";
import { parseBudgetCsv, parseBudgetPdfText } from "./import";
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
  const extraction = yield* assets.getOverview(input).pipe(Effect.mapError(unavailable));
  if (extraction.status === "pending" || extraction.status === "running")
    return yield* reject("Assets is still processing this statement. Try Preview again shortly.");
  if (extraction.status !== "completed")
    return yield* reject("Assets could not extract this statement. Try a text PDF or a UTF-8 CSV.");
  if (extraction.totalBytes >= maxBudgetBytes)
    return yield* reject("The extracted statement is too large.");
  const hash = asset.checksum.toLowerCase();
  if (asset.mimeType === "application/pdf") {
    const extracted = yield* assets.readText({ ...input, maxBytes: maxBudgetBytes }).pipe(Effect.mapError(unavailable));
    if (!extracted || extracted.byteSize !== extraction.totalBytes)
      return yield* reject("The extracted statement is not ready. Try Preview again.");
    return { hash, rows: yield* parseBudgetPdfText(extracted.content) };
  }
  // Xberg's CSV text view does not preserve cell boundaries or CSV quoting.
  // Parse the immutable original once the shared Assets processor has finished.
  const { body } = yield* assets.downloadAttachment(input).pipe(Effect.mapError(unavailable));
  const content = yield* Effect.tryPromise({
    try: async () => new TextDecoder("utf-8", { fatal: true }).decode(await new Response(body).arrayBuffer()),
    catch: () => reject("Could not read this CSV. Verify that it was saved as UTF-8."),
  });
  return { hash, rows: yield* parseBudgetCsv(content) };
});
