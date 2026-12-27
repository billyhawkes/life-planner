import { Context, Effect, FileSystem, Path, Schema, Stream } from "effect";
import { Csv } from "effect/encoding";
import { MerchantCatalog, typesForAmount, type BudgetRow } from "./schema";

const normalizeMerchant = (description: string) =>
  description.normalize("NFKD").toLowerCase().replace(/\p{M}+/gu, "")
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const merchantMatcher = Effect.fnUntraced(function* (csv: string) {
  const [, ...rows] = yield* Stream.make(csv).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ ignoreEmptyLines: true })),
    Stream.runCollect,
    Effect.flatMap(Schema.decodeUnknownEffect(MerchantCatalog)),
  );
  const rules = rows.map(([alias, match, category, type, direction]) => ({
    alias: normalizeMerchant(alias), match, category, type, direction,
  }));
  // Check newer exact rules first so later catalog entries can override earlier ones.
  const exact = rules.filter(({ match }) => match === "exact").reverse();
  const prefixes = rules.filter(({ match }) => match === "starts_with").sort((a, b) => b.alias.length - a.alias.length);
  const phrases = rules.filter(({ match }) => match === "contains");
  return (description: string, cents: number) => {
    const merchant = normalizeMerchant(description);
    const direction = cents > 0 ? "credit" : "debit";
    const applies = (rule: typeof rules[number]) => !rule.direction || rule.direction === direction;
    return exact.find((rule) => applies(rule) && rule.alias === merchant)
      ?? prefixes.find((rule) => applies(rule) && (merchant === rule.alias || merchant.startsWith(`${rule.alias} `)))
      ?? phrases.find((rule) => applies(rule) && ` ${merchant} `.includes(` ${rule.alias} `))
      ?? null;
  };
});

export const MerchantCsv = Context.Reference<string>("MerchantCsv", { defaultValue: () => "" });
export const loadMerchantMatcher = Effect.gen(function* () {
  const bundled = yield* MerchantCsv;
  if (bundled) return yield* merchantMatcher(bundled);
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const catalogPath = yield* path.fromFileUrl(new URL("./merchants.csv", import.meta.url));
  const catalog = yield* fs.readFileString(catalogPath);
  return yield* merchantMatcher(catalog);
});

export const suggestBudgetDefaults = (matchMerchant: Effect.Success<typeof loadMerchantMatcher>) =>
  (row: typeof BudgetRow.Type): typeof BudgetRow.Type => {
    const merchant = matchMerchant(row.description, row.cents);
    const suggestedType = merchant?.type;
    const type = row.type === "unclassified" && suggestedType && typesForAmount(row.cents).includes(suggestedType)
      ? suggestedType : row.type;
    const category = type === "transfer" ? "Transfers"
      : type === "investment-contribution" || type === "investment-withdrawal" ? "Investments"
      : type === "income" && merchant?.category !== "Interest" ? "Income"
      : merchant?.category;
    return { ...row, type, categories: row.categories.length ? row.categories : category ? [category] : [] };
  };
