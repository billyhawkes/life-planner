import { it, expect } from "@effect/vitest";
import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import {
  loadMerchantMatcher,
  merchantMatcher,
  suggestBudgetDefaults,
} from "./categories";
import { parseBudgetCsv, parseBudgetPdfText } from "./import";
import type { BudgetRow } from "./schema";

const defaults = loadMerchantMatcher.pipe(
  Effect.provide(BunServices.layer),
  Effect.map(suggestBudgetDefaults),
);

const category = defaults.pipe(
  Effect.map(
    (suggestDefaults) => (row: typeof BudgetRow.Type) =>
      suggestDefaults(row).categories[0] ?? null,
  ),
);

const row = (
  description: string,
  fields: Partial<typeof BudgetRow.Type> = {},
) => ({
  description,
  date: "2026-11-20",
  cents: -100,
  type: "expense" as const,
  categories: [],
  ...fields,
});

it.effect(
  "suggests categories for known descriptions, including accented and separator-heavy names",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(suggestBudgetCategory(row("Café #487"))).toBe("Dining");
      expect(suggestBudgetCategory(row("UBER*EATS CA"))).toBe("Dining");
      expect(suggestBudgetCategory(row("CLOUDFLARE SAN FRANCISCO USA"))).toBe(
        "Software",
      );
      expect(
        suggestBudgetCategory(row("CLOUDFLARE SAN FRANCISCO USA (USD -5.82)")),
      ).toBe("Software");
      expect(suggestBudgetCategory(row("CARD PURCHASE Cloudflare"))).toBe(
        "Software",
      );
      expect(suggestBudgetCategory(row("NETFLIX"))).toBe("Entertainment");
      expect(suggestBudgetCategory(row("NO-FRILLS #100"))).toBe("Groceries");
      expect(suggestBudgetCategory(row("Interest Charged"))).toBe("Bank fees");
      expect(
        suggestBudgetCategory(
          row("Interest received", { type: "income", cents: 100 }),
        ),
      ).toBe("Interest");
    }),
);

it.effect("categorizes OVHcloud, GitHub, and YouTube Premium as Software", () =>
  Effect.gen(function* () {
    const suggestBudgetCategory = yield* category;

    expect(suggestBudgetCategory(row("OVHcloud Montreal CAN"))).toBe(
      "Software",
    );
    expect(
      suggestBudgetCategory(row("GITHUB SAN FRANCISCO USA (USD -10.30)")),
    ).toBe("Software");
    expect(suggestBudgetCategory(row("GOOGLE *YOUTUBEPREMIUM"))).toBe(
      "Software",
    );
    expect(
      suggestBudgetCategory(row("GOOGLE *YouTubePremium HALIFAX CAN")),
    ).toBe("Software");
    expect(
      suggestBudgetCategory(row("CARD PURCHASE OVHcloud Montreal CAN")),
    ).toBe("Software");
    expect(
      suggestBudgetCategory(
        row("CARD PURCHASE GITHUB SAN FRANCISCO USA (USD -10.30)"),
      ),
    ).toBe("Software");
    expect(
      suggestBudgetCategory(
        row("CARD PURCHASE GOOGLE *YouTubePremium HALIFAX CAN"),
      ),
    ).toBe("Software");
  }),
);

it.effect("prefers known transaction types over merchant names", () =>
  Effect.gen(function* () {
    const suggestBudgetCategory = yield* category;

    expect(
      suggestBudgetCategory(row("STARBUCKS payment", { type: "transfer" })),
    ).toBe("Transfers");
    expect(
      suggestBudgetCategory(
        row("Broker deposit", { type: "investment-contribution" }),
      ),
    ).toBe("Investments");
    expect(suggestBudgetCategory(row("POS 923240"))).toBeNull();
  }),
);

it.effect(
  "categorizes the audited Google Services descriptor as Software",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(
        suggestBudgetCategory(
          row("CARD PURCHASE GOOGLE *SERVICES HALIFAX CAN"),
        ),
      ).toBe("Software");
      expect(suggestBudgetCategory(row("GOOGLE *SERVICES"))).toBe("Software");
    }),
);

it.effect(
  "categorizes audited purchases but leaves unidentified merchants uncategorized",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(
        suggestBudgetCategory(row("ABC*6759-ANYTIME FITNE TOTTENHAM CAN")),
      ).toBe("Health");
      expect(
        suggestBudgetCategory(row("SQ *BELLWOODS - LAMBO' Toronto CAN")),
      ).toBe("Dining");
      expect(
        suggestBudgetCategory(row("SQ *HOCKLEY GENERAL ST Orangeville CAN")),
      ).toBe("Groceries");
      expect(
        suggestBudgetCategory(
          row("FOTOHAUS FRITZ LAUENER AG 6.50 CHF • 1.709231 exchange rate"),
        ),
      ).toBe("Shopping");
      expect(suggestBudgetCategory(row("SPORTING LIFE 10K LONDON CAN"))).toBe(
        "Entertainment",
      );
      expect(suggestBudgetCategory(row("SP MUSORA MEDIA"))).toBe(
        "Subscription",
      );
      expect(suggestBudgetCategory(row("Plug Canna6is TORONTO CAN"))).toBe(
        "Other",
      );
      expect(
        suggestBudgetCategory(row("1344 PBC MISSISSAUGA MISSISSAUGA CAN")),
      ).toBeNull();
    }),
);

it.effect(
  "matches shortened merchant aliases across description variants",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(suggestBudgetCategory(row("ALIBABA'S TORONTO CAN"))).toBe(
        "Dining",
      );
      expect(suggestBudgetCategory(row("ALIBABA'S #42"))).toBe("Dining");
      expect(suggestBudgetCategory(row("SQ *HOCKLEY GENERAL STORE"))).toBe(
        "Groceries",
      );
      expect(suggestBudgetCategory(row("SP MUSORA"))).toBe("Subscription");
    }),
);

it.effect(
  "categorizes the statement merchants without treating subway transit as dining",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(suggestBudgetCategory(row("SHOXS BILLIARD LOUNGE"))).toBe(
        "Dining",
      );
      expect(suggestBudgetCategory(row("LS BANTYS ROOST GOLF"))).toBe(
        "Entertainment",
      );
      expect(suggestBudgetCategory(row("SUBWAY 52944"))).toBe("Dining");
      expect(suggestBudgetCategory(row("TTC SUBWAY FARE"))).toBe("Transport");
    }),
);

it.effect(
  "categorizes dentistry as a whole word in merchant descriptions",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(suggestBudgetCategory(row("DENTISTRY"))).toBe("Health");
      expect(suggestBudgetCategory(row("SMILES DENTISTRY"))).toBe("Health");
      expect(suggestBudgetCategory(row("DENTISTRYPLUS"))).toBeNull();
    }),
);

it.effect("suggests categories for the year-import merchant descriptors", () =>
  Effect.gen(function* () {
    const suggestBudgetCategory = yield* category;

    expect(suggestBudgetCategory(row("POS PET VALU #123"))).toBe("Shopping");
    expect(suggestBudgetCategory(row("POS DOLLARAMA #123"))).toBe("Shopping");
    expect(suggestBudgetCategory(row("WL *STEAM PURCHASE"))).toBe(
      "Entertainment",
    );
    expect(suggestBudgetCategory(row("PROTON AG"))).toBe("Software");
    expect(suggestBudgetCategory(row("THISTLE GOLF RETAIL MARKHAM CAN"))).toBe(
      "Shopping",
    );
    expect(suggestBudgetCategory(row("THISTLE GOLF FB MARKHAM CAN"))).toBe(
      "Shopping",
    );
    expect(suggestBudgetCategory(row("COCA COLA BRAMPTON ON"))).toBe("Dining");
    expect(suggestBudgetCategory(row("AS11 - COMBISHOP M-PIER"))).toBeNull();
  }),
);

it.effect("categorizes OpenAI, ChatGPT, BarBurrito, and LCBO purchases", () =>
  Effect.gen(function* () {
    const suggestBudgetCategory = yield* category;

    expect(suggestBudgetCategory(row("OPENAI *CHATGPT SUBSCR"))).toBe(
      "Software",
    );
    expect(
      suggestBudgetCategory(row("OPENAI *CHATGPT SUBSCR SAN FRANCISCO")),
    ).toBe("Software");
    expect(suggestBudgetCategory(row("OPENAI API"))).toBe("Software");
    expect(suggestBudgetCategory(row("CARD PURCHASE CHATGPT PLUS"))).toBe(
      "Software",
    );
    expect(suggestBudgetCategory(row("BARBURRITO 1151 WESTON"))).toBe("Dining");
    expect(suggestBudgetCategory(row("POS QUESADA BURRITOS #123"))).toBe(
      "Dining",
    );
    expect(suggestBudgetCategory(row("LCBO/RAO #0295"))).toBe("Groceries");
  }),
);

it.effect(
  "defaults Shoppers Drug Mart to Shopping and other pharmacy descriptions to Health",
  () =>
    Effect.gen(function* () {
      const suggestBudgetCategory = yield* category;

      expect(suggestBudgetCategory(row("SHOPPERS DRUG MART #123"))).toBe(
        "Shopping",
      );
      expect(suggestBudgetCategory(row("SHOPPERS DRUG MART PHARMACY"))).toBe(
        "Shopping",
      );
      expect(suggestBudgetCategory(row("MAIN STREET PHARMACY"))).toBe("Health");
    }),
);

it.effect(
  "prefers exact aliases, then the longest prefix, then whole phrases",
  () =>
    Effect.gen(function* () {
      const match = yield* merchantMatcher(`alias,match,category,type,direction
Market,contains,Shopping
West,starts_with,Other
West Market,starts_with,Groceries
"West Market, Café",exact,Dining
`);
      expect(match(" WEST-MARKET CAFE ", -100)?.category).toBe("Dining");
      expect(match("West Market #42", -100)?.category).toBe("Groceries");
      expect(match("Main Street Market", -100)?.category).toBe("Shopping");
      expect(match("WESTERN MARKETING", -100)).toBeNull();
    }),
);

it.effect(
  "skips rules for the opposite direction before applying match precedence",
  () =>
    Effect.gen(function* () {
      const match = yield* merchantMatcher(`alias,match,category,type,direction
Card,contains,Shopping
Store Card,starts_with,Other,expense,debit
Store Card,exact,Transfers,transfer,credit
Store Card,exact,Other,expense,debit
Store Card,exact,Bank fees,expense,debit
Store Card fee,exact,Transfers,transfer,credit
`);
      expect(match("Store Card", 100)?.category).toBe("Transfers");
      expect(match("Store Card", -100)?.category).toBe("Bank fees");
      expect(match("Store Card adjustment", 100)?.category).toBe("Shopping");
      expect(match("Store Card adjustment", -100)?.category).toBe("Other");
      expect(match("Store Card fee", -100)?.category).toBe("Other");
    }),
);

it.effect("rejects invalid match modes, headers, and categories", () =>
  Effect.gen(function* () {
    expect(
      (yield* merchantMatcher(
        "alias,match,category,type,direction\nStore,regex,Dining",
      ).pipe(Effect.result))._tag,
    ).toBe("Failure");
    expect(
      (yield* merchantMatcher(
        "merchant,match,category,type,direction\nStore,exact,Dining",
      ).pipe(Effect.result))._tag,
    ).toBe("Failure");
    expect(
      (yield* merchantMatcher(
        "alias,match,category,type,direction\nStore,exact,Not a category",
      ).pipe(Effect.result))._tag,
    ).toBe("Failure");
    expect(
      (yield* merchantMatcher(
        "alias,match,category,type,direction\nStore,exact,Dining,Not a type",
      ).pipe(Effect.result))._tag,
    ).toBe("Failure");
    expect(
      (yield* merchantMatcher(
        "alias,match,category,type,direction\nStore,exact,Dining,expense,incoming",
      ).pipe(Effect.result))._tag,
    ).toBe("Failure");
  }),
);

it.effect(
  "applies Cloudflare merchant defaults to CSV and PDF charges without overriding known values",
  () =>
    Effect.gen(function* () {
      const suggestDefaults = yield* defaults;

      const csv = `date,description,amount,type,category
2026-11-01,CLOUDFLARE SAN FRANCISCO USA (USD -5.82),-8.25,,
2026-11-02,CLOUDFLARE,+8.25,,
2026-11-03,CLOUDFLARE,-8.25,transfer,Other
2026-11-04,CLOUDFLAREPLUS,-8.25,,`;
      const rows = yield* parseBudgetCsv(csv);
      expect(rows.map(suggestDefaults).map(({ type }) => type)).toEqual([
        "expense",
        "unclassified",
        "transfer",
        "unclassified",
      ]);
      expect(suggestDefaults(rows[2]).categories).toEqual(["Other"]);

      const pdf =
        "Date Description Amount\n2026-11-01 CLOUDFLARE SAN FRANCISCO USA (USD -5.82) -8.25";
      const [charge] = yield* parseBudgetPdfText(pdf);
      expect(suggestDefaults(charge)).toMatchObject({
        type: "expense",
        categories: ["Software"],
      });
    }),
);

it.effect(
  "uses catalog defaults for investment contributions, direct deposits, and interest",
  () =>
    Effect.gen(function* () {
      const suggestDefaults = yield* defaults;

      const unclassified = { type: "unclassified" } as const;
      expect(
        suggestDefaults(row("Auto-withdrawal by WS Investments", unclassified)),
      ).toMatchObject({
        type: "investment-contribution",
        categories: ["Investments"],
      });
      for (const description of [
        "Direct deposit from KRAK CONSULTANT",
        "Direct deposit from CANADA",
      ]) {
        expect(
          suggestDefaults(row(description, { ...unclassified, cents: 100 })),
        ).toMatchObject({
          type: "income",
          categories: ["Income"],
        });
        expect(suggestDefaults(row(description, unclassified)).type).toBe(
          "unclassified",
        );
      }
      expect(
        suggestDefaults(
          row("Auto-withdrawal by WS Investments", {
            ...unclassified,
            cents: 100,
          }),
        ).type,
      ).toBe("unclassified");
      expect(
        suggestDefaults(
          row("Interest received", { ...unclassified, cents: 100 }),
        ).type,
      ).toBe("income");
      expect(suggestDefaults(row("Interest charged", unclassified)).type).toBe(
        "expense",
      );
    }),
);

it.effect("recognizes Neo credit card payments as transfers", () =>
  Effect.gen(function* () {
    const suggestDefaults = yield* defaults;

    for (const description of [
      "Payment Received, Thank you",
      "Payment Received - Thank You",
    ]) {
      expect(
        suggestDefaults(
          row(description, { type: "unclassified", cents: 2000 }),
        ),
      ).toMatchObject({ type: "transfer", categories: ["Transfers"] });
      expect(
        suggestDefaults(row(description, { type: "unclassified" })),
      ).toMatchObject({ type: "unclassified", categories: [] });
    }
  }),
);

it.effect(
  "classifies recognized Neo purchases without changing existing types or categories",
  () =>
    Effect.gen(function* () {
      const suggestDefaults = yield* defaults;

      const merchants = [
        ["OVHcloud Montreal CAN", "Software"],
        ["Steam Purchase 425-952-2985 DEU", "Entertainment"],
        ["ABC*6759-ANYTIME FITNE TOTTENHAM CAN", "Health"],
        ["GITHUB SAN FRANCISCO USA (USD -10.30)", "Software"],
        ["GOOGLE *YouTubePremium HALIFAX CAN", "Software"],
        ["DOMINO'S PIZZA #1051 TORONTO CAN", "Dining"],
        ["UBER CANADA/UBEREATS TORONTO CAN", "Dining"],
        ["STEAMGAMES.COM SEATTLE USA", "Entertainment"],
        ["FRESHCO #123 TORONTO CAN", "Groceries"],
        ["Amazon.ca TORONTO CAN", "Shopping"],
        ["PRESTO FARE/ABCD1234 TORONTO CAN", "Transport"],
        ["GOOGLE *SERVICES HALIFAX CAN", "Software"],
      ];
      for (const [description, category] of merchants) {
        expect(
          suggestDefaults(row(description, { type: "unclassified" })),
        ).toMatchObject({ type: "expense", categories: [category] });
        expect(
          suggestDefaults(
            row(description, { type: "unclassified", cents: 100 }),
          ),
        ).toMatchObject({ type: "unclassified", categories: [category] });
      }
      expect(
        suggestDefaults(
          row("OVHcloud Montreal CAN", {
            type: "unclassified",
            categories: ["Other"],
          }),
        ),
      ).toMatchObject({ type: "expense", categories: ["Other"] });
      expect(
        suggestDefaults(
          row("OVHcloud Montreal CAN", {
            type: "transfer",
            categories: ["Other"],
          }),
        ),
      ).toMatchObject({ type: "transfer", categories: ["Other"] });
      expect(
        suggestDefaults(
          row("Unknown merchant", {
            type: "unclassified",
            categories: ["Other"],
          }),
        ),
      ).toMatchObject({ type: "unclassified", categories: ["Other"] });
    }),
);

it.effect(
  "recognizes outbound account transfers without treating all withdrawals as transfers or expenses",
  () =>
    Effect.gen(function* () {
      const suggestDefaults = yield* defaults;

      const unclassified = { type: "unclassified" } as const;
      expect(
        suggestDefaults(row("Transfer from 123456 to 654321", unclassified)),
      ).toMatchObject({ type: "transfer", categories: ["Transfers"] });
      expect(
        suggestDefaults(
          row("Transfer from customer", { ...unclassified, cents: 100 }),
        ),
      ).toMatchObject({ type: "unclassified", categories: [] });
      for (const description of [
        "Interac e-Transfer sent to a contact",
        "Auto-withdrawal by Neo Financial",
      ]) {
        expect(suggestDefaults(row(description, unclassified))).toMatchObject({
          type: "unclassified",
          categories: [],
        });
      }
      expect(
        suggestDefaults(row("GOOGLE *SERVICES", unclassified)),
      ).toMatchObject({ type: "unclassified", categories: ["Software"] });
    }),
);

it.effect(
  "leaves ambiguous incoming payments for review and preserves known transfers",
  () =>
    Effect.gen(function* () {
      const suggestDefaults = yield* defaults;

      const [payment] = yield* parseBudgetCsv(
        "date,description,amount\n2026-11-01,Payment received from customer,500",
      );
      expect(suggestDefaults(payment)).toMatchObject({
        type: "unclassified",
        categories: [],
      });
      expect(suggestDefaults({ ...payment, type: "transfer" })).toMatchObject({
        type: "transfer",
        categories: ["Transfers"],
      });
    }),
);
