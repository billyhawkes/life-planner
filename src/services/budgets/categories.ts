import { Effect, FileSystem, Schema, Stream } from "effect";
import { Csv } from "effect/encoding";
import { fileURLToPath } from "node:url";
import { MerchantCatalog, type BudgetRow } from "./schema";

const normalizeMerchant = (description: string) =>
  description.normalize("NFKD").toLowerCase().replace(/\p{M}+/gu, "")
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const merchantMatcher = Effect.fnUntraced(function* (csv: string) {
  const [, ...rows] = yield* Stream.make(csv).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ ignoreEmptyLines: true })),
    Stream.runCollect,
    Effect.flatMap(Schema.decodeUnknownEffect(MerchantCatalog)),
  );
  const rules = rows.map(([alias, match, category]) => ({ alias: normalizeMerchant(alias), match, category }));
  const exact = new Map(rules.filter(({ match }) => match === "exact").map(({ alias, category }) => [alias, category]));
  const prefixes = rules.filter(({ match }) => match === "starts_with").sort((a, b) => b.alias.length - a.alias.length);
  const phrases = rules.filter(({ match }) => match === "contains");
  return (description: string) => {
    const merchant = normalizeMerchant(description);
    return exact.get(merchant)
      ?? prefixes.find(({ alias }) => merchant === alias || merchant.startsWith(`${alias} `))?.category
      ?? phrases.find(({ alias }) => ` ${merchant} `.includes(` ${alias} `))?.category
      ?? null;
  };
});

export const loadMerchantMatcher = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const catalog = yield* fs.readFileString(fileURLToPath(new URL("./merchants.csv", import.meta.url)));
  return yield* merchantMatcher(catalog);
});

export const suggestBudgetCategory = (matchMerchant: Effect.Success<typeof loadMerchantMatcher>) =>
  ({ description, type }: Pick<typeof BudgetRow.Type, "description" | "type">) => {
    if (type === "transfer") return "Transfers";
    if (type === "investment-contribution" || type === "investment-withdrawal") return "Investments";
    const suggestion = matchMerchant(description);
    if (type === "income") return suggestion === "Interest" ? suggestion : "Income";
    return suggestion;
  };
