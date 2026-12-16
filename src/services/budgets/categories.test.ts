import { expect, it } from "bun:test";
import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { loadMerchantMatcher, merchantMatcher, suggestBudgetDefaults } from "./categories";
import { parseBudgetCsv, parseBudgetPdfText } from "./import";
import type { BudgetRow } from "./schema";

const suggestDefaults = suggestBudgetDefaults(await Effect.runPromise(loadMerchantMatcher.pipe(Effect.provide(BunServices.layer))));
const suggestBudgetCategory = (row: typeof BudgetRow.Type) => suggestDefaults(row).categories[0] ?? null;

const row = (description: string, fields: Partial<typeof BudgetRow.Type> = {}) => ({
  description, date: "2026-11-20", cents: -100, type: "expense" as const, categories: [], ...fields,
});

it("suggests categories for known descriptions, including accented and separator-heavy names", () => {
  expect(suggestBudgetCategory(row("Café #487"))).toBe("Dining");
  expect(suggestBudgetCategory(row("UBER*EATS CA"))).toBe("Dining");
  expect(suggestBudgetCategory(row("GOOGLE *YOUTUBEPREMIUM"))).toBe("Entertainment");
  expect(suggestBudgetCategory(row("CLOUDFLARE SAN FRANCISCO USA"))).toBe("Software");
  expect(suggestBudgetCategory(row("CLOUDFLARE SAN FRANCISCO USA (USD -5.82)"))).toBe("Software");
  expect(suggestBudgetCategory(row("CARD PURCHASE Cloudflare"))).toBe("Software");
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
  const match = Effect.runSync(merchantMatcher(`alias,match,category,type,direction
Market,contains,Shopping
West,starts_with,Other
West Market,starts_with,Groceries
"West Market, Café",exact,Dining
`));
  expect(match(" WEST-MARKET CAFE ", -100)?.category).toBe("Dining");
  expect(match("West Market #42", -100)?.category).toBe("Groceries");
  expect(match("Main Street Market", -100)?.category).toBe("Shopping");
  expect(match("WESTERN MARKETING", -100)).toBeNull();
});

it("skips rules for the opposite direction before applying match precedence", () => {
  const match = Effect.runSync(merchantMatcher(`alias,match,category,type,direction
Card,contains,Shopping
Store Card,starts_with,Other,expense,debit
Store Card,exact,Transfers,transfer,credit
Store Card,exact,Other,expense,debit
Store Card,exact,Bank fees,expense,debit
Store Card fee,exact,Transfers,transfer,credit
`));
  expect(match("Store Card", 100)?.category).toBe("Transfers");
  expect(match("Store Card", -100)?.category).toBe("Bank fees");
  expect(match("Store Card adjustment", 100)?.category).toBe("Shopping");
  expect(match("Store Card adjustment", -100)?.category).toBe("Other");
  expect(match("Store Card fee", -100)?.category).toBe("Other");
});

it("rejects invalid match modes, headers, and categories", () => {
  expect(() => Effect.runSync(merchantMatcher("alias,match,category,type,direction\nStore,regex,Dining"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("merchant,match,category,type,direction\nStore,exact,Dining"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("alias,match,category,type,direction\nStore,exact,Not a category"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("alias,match,category,type,direction\nStore,exact,Dining,Not a type"))).toThrow();
  expect(() => Effect.runSync(merchantMatcher("alias,match,category,type,direction\nStore,exact,Dining,expense,incoming"))).toThrow();
});

it("applies Cloudflare merchant defaults to CSV and PDF charges without overriding known values", async () => {
  const csv = `date,description,amount,type,category
2026-11-01,CLOUDFLARE SAN FRANCISCO USA (USD -5.82),-8.25,,
2026-11-02,CLOUDFLARE,+8.25,,
2026-11-03,CLOUDFLARE,-8.25,transfer,Other
2026-11-04,CLOUDFLAREPLUS,-8.25,,`;
  const rows = await Effect.runPromise(parseBudgetCsv(csv));
  expect(rows.map(suggestDefaults).map(({ type }) => type)).toEqual(["expense", "unclassified", "transfer", "unclassified"]);
  expect(suggestDefaults(rows[2]).categories).toEqual(["Other"]);

  const pdf = "Date Description Amount\n2026-11-01 CLOUDFLARE SAN FRANCISCO USA (USD -5.82) -8.25";
  const [charge] = await Effect.runPromise(parseBudgetPdfText(pdf));
  expect(suggestDefaults(charge)).toMatchObject({ type: "expense", categories: ["Software"] });
});

it("uses catalog defaults for investment contributions, direct deposits, and interest", () => {
  const unclassified = { type: "unclassified" } as const;
  expect(suggestDefaults(row("Auto-withdrawal by WS Investments", unclassified))).toMatchObject({
    type: "investment-contribution", categories: ["Investments"],
  });
  expect(suggestDefaults(row("Direct deposit from KRAK CONSULTANT", { ...unclassified, cents: 100 }))).toMatchObject({
    type: "income", categories: ["Income"],
  });
  expect(suggestDefaults(row("Auto-withdrawal by WS Investments", { ...unclassified, cents: 100 })).type).toBe("unclassified");
  expect(suggestDefaults(row("Direct deposit from KRAK CONSULTANT", unclassified)).type).toBe("unclassified");
  expect(suggestDefaults(row("Interest received", { ...unclassified, cents: 100 })).type).toBe("income");
  expect(suggestDefaults(row("Interest charged", unclassified)).type).toBe("expense");
});

it("recognizes Neo credit card payments as transfers", () => {
  for (const description of ["Payment Received, Thank you", "Payment Received - Thank You"]) {
    expect(suggestDefaults(row(description, { type: "unclassified", cents: 2000 })))
      .toMatchObject({ type: "transfer", categories: ["Transfers"] });
    expect(suggestDefaults(row(description, { type: "unclassified" })))
      .toMatchObject({ type: "unclassified", categories: [] });
  }
});

it("leaves ambiguous incoming payments for review and preserves known transfers", async () => {
  const [payment] = await Effect.runPromise(parseBudgetCsv(
    "date,description,amount\n2026-11-01,Payment received from customer,500",
  ));
  expect(suggestDefaults(payment)).toMatchObject({ type: "unclassified", categories: [] });
  expect(suggestDefaults({ ...payment, type: "transfer" })).toMatchObject({ type: "transfer", categories: ["Transfers"] });
});
