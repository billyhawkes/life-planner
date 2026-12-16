import { expect, it } from "bun:test";
import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { loadMerchantMatcher, merchantMatcher, suggestBudgetCategory as makeSuggestion } from "./categories";
import type { BudgetRow } from "./schema";

const suggestBudgetCategory = makeSuggestion(await Effect.runPromise(loadMerchantMatcher.pipe(Effect.provide(BunServices.layer))));

const row = (description: string, fields: Partial<typeof BudgetRow.Type> = {}) => ({
  description, date: "2026-11-20", cents: -100, type: "expense" as const, categories: [], ...fields,
});

it("suggests categories for known descriptions, including accented and separator-heavy names", () => {
  expect(suggestBudgetCategory(row("Café #487"))).toBe("Dining");
  expect(suggestBudgetCategory(row("UBER*EATS CA"))).toBe("Dining");
  expect(suggestBudgetCategory(row("GOOGLE *YOUTUBEPREMIUM"))).toBe("Entertainment");
  expect(suggestBudgetCategory(row("CLOUDFLARE SAN FRANCISCO USA"))).toBe("Software");
  expect(suggestBudgetCategory(row("NETFLIX"))).toBe("Entertainment");
  expect(suggestBudgetCategory(row("NO-FRILLS #100"))).toBe("Groceries");
  expect(suggestBudgetCategory(row("Interest Charged"))).toBe("Bank fees");
  expect(suggestBudgetCategory(row("Interest received", { type: "income", cents: 100 }))).toBe("Interest");
});

it("prefers known transaction types over merchant names", () => {
  expect(suggestBudgetCategory(row("STARBUCKS payment", { type: "transfer" }))).toBe("Transfers");
  expect(suggestBudgetCategory(row("Broker deposit", { type: "investment-contribution" }))).toBe("Investments");
  expect(suggestBudgetCategory(row("POS 923240"))).toBeNull();
});

it("categorizes the statement merchants without treating subway transit as dining", () => {
  expect(suggestBudgetCategory(row("SHOXS BILLIARD LOUNGE"))).toBe("Dining");
  expect(suggestBudgetCategory(row("LS BANTYS ROOST GOLF"))).toBe("Entertainment");
  expect(suggestBudgetCategory(row("SUBWAY 52944"))).toBe("Dining");
  expect(suggestBudgetCategory(row("TTC SUBWAY FARE"))).toBe("Transport");
});

it("categorizes dentistry as a whole word in merchant descriptions", () => {
  expect(suggestBudgetCategory(row("DENTISTRY"))).toBe("Health");
  expect(suggestBudgetCategory(row("SMILES DENTISTRY"))).toBe("Health");
  expect(suggestBudgetCategory(row("DENTISTRYPLUS"))).toBeNull();
});

it("prefers exact aliases, then the longest prefix, then whole phrases", () => {
  const match = Effect.runSync(merchantMatcher(`alias,match,category
Market,contains,Shopping
West,starts_with,Other
West Market,starts_with,Groceries
"West Market, Café",exact,Dining
`));
  expect(match(" WEST-MARKET CAFE ")).toBe("Dining");
  expect(match("West Market #42")).toBe("Groceries");
  expect(match("Main Street Market")).toBe("Shopping");
  expect(match("WESTERN MARKETING")).toBeNull();
});

it("rejects invalid match modes, headers, and categories", () => {
  expect(() => Effect.runSync(merchantMatcher("alias,match,category\nStore,regex,Dining"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("merchant,match,category\nStore,exact,Dining"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("alias,match,category\nStore,exact,Not a category"))).toThrow();
});
