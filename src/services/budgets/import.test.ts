import { describe, expect, it } from "bun:test";
import { Effect } from "effect";
import { parseBudgetCsv, parseBudgetPdfText } from "./import";

describe("statement parsing", () => {
  it("rejects CSV rows with missing columns or malformed quoting", async () => {
    for (const row of ["2026-11-01,Coffee", '2026-11-01,"Unclosed,-4.00']) {
      const error = await Effect.runPromise(Effect.flip(parseBudgetCsv(`date,description,amount\n${row}`)));
      expect(error.message).toContain("Check quoting and column counts");
    }
  });

  it("preserves quoted UTF-8 CSV cells and exact signed cents", async () => {
    const csv = '\uFEFFdescription,date,amount,type,category\r\n"Café, beans",2026-02-28,"-$1,200.01",expense,Groceries\r\nPay,2026-03-01,+3000,income,';
    expect(await Effect.runPromise(parseBudgetCsv(csv))).toEqual([
      { date: "2026-02-28", description: "Café, beans", cents: -120001, type: "expense", categories: ["Groceries"] },
      { date: "2026-03-01", description: "Pay", cents: 300000, type: "income", categories: [] },
    ]);
  });

  it("accepts multiple semicolon-separated categories", async () => {
    const csv = "date,description,amount,categories\n2026-11-01,Cloudflare,-5,Software; Subscription; Software";
    const rows = await Effect.runPromise(parseBudgetCsv(csv));
    expect(rows[0]?.categories).toEqual(["Software", "Subscription"]);
  });

  it("rejects the whole file if a row has an invalid date or classification", async () => {
    for (const row of ["2026-02-29,Coffee,-4,expense", "2026-02-28,Wrong sign,+4,expense"]) {
      const error = await Effect.runPromise(Effect.flip(parseBudgetCsv(`date,description,amount,type\n${row}`)));
      expect(error.message).toContain("Nothing was imported");
    }
  });

  it("classifies known bank descriptions only in the expected direction and preserves explicit types", async () => {
    const csv = `date,description,amount,type
2026-11-01,Auto-withdrawal by WS Investments,-50,
2026-11-01,Direct deposit from KRAK CONSULTANT,100,
2026-11-02,Auto-withdrawal by WS Investments,50,
2026-11-02,Direct deposit from KRAK CONSULTANT,-100,
2026-11-03,Auto-withdrawal by WS Investments,-50,transfer`;
    const rows = await Effect.runPromise(parseBudgetCsv(csv));
    expect(rows.map(({ type }) => type)).toEqual([
      "investment-contribution", "income", "unclassified", "unclassified", "transfer",
    ]);
  });

  it("classifies the same descriptions in PDF statements", async () => {
    const text = `Date Description Amount
2026-11-01 Auto-withdrawal by WS Investments -50.00
2026-11-01 Direct deposit from KRAK CONSULTANT +100.00`;
    const rows = await Effect.runPromise(parseBudgetPdfText(text));
    expect(rows.map(({ type }) => type)).toEqual(["investment-contribution", "income"]);
  });

  it("preserves repeat purchases as separate rows", async () => {
    const text = "Date Description Amount\n2026-05-01 Coffee Shop -5.25\n2026-05-01 Coffee Shop -5.25";
    const rows = await Effect.runPromise(parseBudgetPdfText(text));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(rows[1]);
  });

  it("rejects an unsupported or partially read PDF instead of silently dropping lines", async () => {
    const text = "Date Description Amount\n2026-05-01 Coffee Shop -5.25\nUnreadable line";
    const error = await Effect.runPromise(Effect.flip(parseBudgetPdfText(text)));
    expect(error.message).toContain("Nothing was imported");
  });
});
