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

  it("leaves missing CSV types unclassified and preserves explicit types", async () => {
    const csv = `date,description,amount,type
2026-11-01,Auto-withdrawal by WS Investments,-50,
2026-11-01,Direct deposit from KRAK CONSULTANT,100,
2026-11-02,Auto-withdrawal by WS Investments,50,
2026-11-02,Direct deposit from KRAK CONSULTANT,-100,
2026-11-03,Auto-withdrawal by WS Investments,-50,transfer`;
    const rows = await Effect.runPromise(parseBudgetCsv(csv));
    expect(rows.map(({ type }) => type)).toEqual([
      "unclassified", "unclassified", "unclassified", "unclassified", "transfer",
    ]);
  });

  it("preserves repeat purchases as separate rows", async () => {
    const text = "Date Description Amount\n2026-05-01 Coffee Shop -5.25\n2026-05-01 Coffee Shop -5.25";
    const rows = await Effect.runPromise(parseBudgetPdfText(text));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(rows[1]);
  });

  it("recognizes a balance-summary layout without an issuer and reconciles its totals", async () => {
    const text = `Nov 1, 2026 - Nov 30, 2026
New Amount Owing
11.75
0.00
0.00
0.00
0.00
0.00
0.00
0.00
0.00
Transactions
Date Posted Date
Nov 1 Nov 2
Nov 3 Nov 4
Description
Coffee Shop

Payment Received - Thank You

Amount
CAD
-8.25
20.00`;
    expect(await Effect.runPromise(parseBudgetPdfText(text))).toEqual([
      { date: "2026-11-02", description: "Coffee Shop", cents: -825, type: "unclassified", categories: [] },
      { date: "2026-11-04", description: "Payment Received - Thank You", cents: 2000, type: "unclassified", categories: [] },
    ]);
    const error = await Effect.runPromise(Effect.flip(parseBudgetPdfText(text.replace("11.75", "12.75"))));
    expect(error.message).toContain("Could not reconcile the statement");
  });

  it("recognizes the running-balance layout without an issuer", async () => {
    const text = `November 2026 Statement
Opening balance 10.00
Closing balance = 15.00
Total deposits + 5.00
Total withdrawals - 0.00
Date Description
Nov 2 Deposit
Deposits Balance
5.00 15.00`;
    expect(await Effect.runPromise(parseBudgetPdfText(text))).toMatchObject([
      { date: "2026-11-02", description: "Deposit", cents: 500 },
    ]);
  });

  it("reads explicit types in an issuer-free typed-activity layout", async () => {
    const text = `Nov 1 — Nov 30, 2026
8.25
-20.00
-11.75
Activity
TRANS. DATE POSTED DATE TYPE
Nov 1 Nov 2 Purchase
Nov 3 Nov 4 Payment
DETAILS
Coffee Shop

Card Payment

AMOUNT ($CAD)
8.25
-20.00`;
    const rows = await Effect.runPromise(parseBudgetPdfText(text));
    expect(rows.map(({ cents, type }) => ({ cents, type }))).toEqual([
      { cents: -825, type: "expense" },
      { cents: 2000, type: "transfer" },
    ]);
  });

  it("rejects an unsupported or partially read PDF instead of silently dropping lines", async () => {
    const text = "Date Description Amount\n2026-05-01 Coffee Shop -5.25\nUnreadable line";
    const error = await Effect.runPromise(Effect.flip(parseBudgetPdfText(text)));
    expect(error.message).toContain("Nothing was imported");
  });
});
