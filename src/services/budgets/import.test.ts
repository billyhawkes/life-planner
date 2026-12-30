import { describe, it, expect } from "@effect/vitest";
import { Effect } from "effect";
import { parseBudgetCsv, parseBudgetPdfText } from "./import";

describe("statement parsing", () => {
  it.effect("rejects CSV rows with missing columns or malformed quoting", () =>
    Effect.gen(function* () {
      for (const row of ["2026-11-01,Coffee", '2026-11-01,"Unclosed,-4.00']) {
        const error = yield* Effect.flip(
          parseBudgetCsv(`date,description,amount\n${row}`),
        );
        expect(error.message).toContain("Check quoting and column counts");
      }
    }),
  );

  it.effect("preserves quoted UTF-8 CSV cells and exact signed cents", () =>
    Effect.gen(function* () {
      const csv =
        '\uFEFFdescription,date,amount,type,category\r\n"Café, beans",2026-02-28,"-$1,200.01",expense,Groceries\r\nPay,2026-03-01,+3000,income,';
      expect(yield* parseBudgetCsv(csv)).toEqual([
        {
          date: "2026-02-28",
          description: "Café, beans",
          cents: -120001,
          type: "expense",
          categories: ["Groceries"],
        },
        {
          date: "2026-03-01",
          description: "Pay",
          cents: 300000,
          type: "income",
          categories: [],
        },
      ]);
    }),
  );

  it.effect("accepts multiple semicolon-separated categories", () =>
    Effect.gen(function* () {
      const csv =
        "date,description,amount,categories\n2026-11-01,Cloudflare,-5,Software; Subscription; Software";
      const rows = yield* parseBudgetCsv(csv);
      expect(rows[0]?.categories).toEqual(["Software", "Subscription"]);
    }),
  );

  it.effect(
    "rejects the whole file if a row has an invalid date or classification",
    () =>
      Effect.gen(function* () {
        for (const row of [
          "2026-02-29,Coffee,-4,expense",
          "2026-02-28,Wrong sign,+4,expense",
        ]) {
          const error = yield* Effect.flip(
            parseBudgetCsv(`date,description,amount,type\n${row}`),
          );
          expect(error.message).toContain("Nothing was imported");
        }
      }),
  );

  it.effect(
    "leaves missing CSV types unclassified and preserves explicit types",
    () =>
      Effect.gen(function* () {
        const csv = `date,description,amount,type
2026-11-01,Auto-withdrawal by WS Investments,-50,
2026-11-01,Direct deposit from KRAK CONSULTANT,100,
2026-11-02,Auto-withdrawal by WS Investments,50,
2026-11-02,Direct deposit from KRAK CONSULTANT,-100,
2026-11-03,Auto-withdrawal by WS Investments,-50,transfer`;
        const rows = yield* parseBudgetCsv(csv);
        expect(rows.map(({ type }) => type)).toEqual([
          "unclassified",
          "unclassified",
          "unclassified",
          "unclassified",
          "transfer",
        ]);
      }),
  );

  it.effect("preserves repeat purchases as separate rows", () =>
    Effect.gen(function* () {
      const text =
        "Date Description Amount\n2026-05-01 Coffee Shop -5.25\n2026-05-01 Coffee Shop -5.25";
      const rows = yield* parseBudgetPdfText(text);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual(rows[1]);
    }),
  );

  it.effect(
    "recognizes a balance-summary layout without an issuer and reconciles its totals",
    () =>
      Effect.gen(function* () {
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
        expect(yield* parseBudgetPdfText(text)).toEqual([
          {
            date: "2026-11-02",
            description: "Coffee Shop",
            cents: -825,
            type: "unclassified",
            categories: [],
          },
          {
            date: "2026-11-04",
            description: "Payment Received - Thank You",
            cents: 2000,
            type: "unclassified",
            categories: [],
          },
        ]);
        const error = yield* Effect.flip(
          parseBudgetPdfText(text.replace("11.75", "12.75")),
        );
        expect(error.message).toContain("Could not reconcile the statement");
      }),
  );

  it.effect("recognizes the running-balance layout without an issuer", () =>
    Effect.gen(function* () {
      const text = `November 2026 Statement
Opening balance 10.00
Closing balance = 15.00
Total deposits + 5.00
Total withdrawals - 0.00
Date Description
Nov 2 Deposit
Deposits Balance
5.00 15.00`;
      expect(yield* parseBudgetPdfText(text)).toMatchObject([
        { date: "2026-11-02", description: "Deposit", cents: 500 },
      ]);
    }),
  );

  it.effect(
    "reconciles all posted-date tables in a multi-page balance-summary statement",
    () =>
      Effect.gen(function* () {
        const offsettingPage = `Transactions
Date Posted Date
Nov 2 Nov 2
Nov 2 Nov 3
Page 3 of 5
Description
Returned purchase

Refund

Amount
CAD
-4.00
4.00
`;
        const text = `Nov 1, 2026 - Nov 30, 2026
Page 1 of 5
New Amount Owing
5.00
0.00
0.00
0.00
0.00
0.00
0.00
0.00
10.00
Transactions
Date Posted Date
Nov 1 Nov 2
Page 2 of 5
Description
Coffee Shop
Amount
CAD
-7.00
${offsettingPage}Transactions
Date Posted Date
Nov 3 Nov 4
Page 4 of 5
Description
Payment Received - Thank You
Amount
CAD
2.00
Transactions
Account information
Page 5 of 5
Amount`;
        const rows = yield* parseBudgetPdfText(text);
        expect(
          rows.map(({ date, description, cents }) => [
            date,
            description,
            cents,
          ]),
        ).toEqual([
          ["2026-11-02", "Coffee Shop", -700],
          ["2026-11-02", "Returned purchase", -400],
          ["2026-11-03", "Refund", 400],
          ["2026-11-04", "Payment Received - Thank You", 200],
        ]);
        const error = yield* Effect.flip(
          parseBudgetPdfText(text.replace("CAD\n2.00", "CAD\n3.00")),
        );
        expect(error.message).toContain("Could not reconcile the statement");
        const missingPage = yield* Effect.flip(
          parseBudgetPdfText(text.replace(offsettingPage, "")),
        );
        expect(missingPage.message).toContain(
          "Could not reconcile the statement",
        );
      }),
  );

  it.effect(
    "reconciles split running-balance columns and ignores the sidebar interest total",
    () =>
      Effect.gen(function* () {
        const text = `May 2026 Statement
Your activity summary
Opening balance
Total deposits
Total withdrawals
Closing balance
Activity details
Date
May 2
May 12
May 25
Jun 1
$10.00
+ $27.00
- $3.00
= $34.00
Description
Withdrawal
First deposit
Second deposit
Interest received
Questions?
Total interest earned
Withdrawals
- $3.00
May 1, 2026 to May 31, 2026
Deposits
$20.00
1-800-555-0100
$2.00
Balance
$7.00
$27.00
$5.00 $32.00
$2.00 $34.00
Page 1 of 1`;
        const rows = yield* parseBudgetPdfText(text);
        expect(
          rows.map(({ date, description, cents }) => [
            date,
            description,
            cents,
          ]),
        ).toEqual([
          ["2026-05-02", "Withdrawal", -300],
          ["2026-05-12", "First deposit", 2000],
          ["2026-05-25", "Second deposit", 500],
          ["2026-06-01", "Interest received", 200],
        ]);
        expect(
          yield* parseBudgetPdfText(text, [
            "May 2 Withdrawal - $3.00 $7.00",
            "May 12 First deposit $20.00 $27.00",
            "May 25 Second deposit $5.00 $32.00",
            "Jun 1 Interest received $2.00 $34.00",
          ]),
        ).toEqual(rows);
        const yearEnd = text.replaceAll("May", "Dec").replace("Jun 1", "Jan 1");
        expect((yield* parseBudgetPdfText(yearEnd)).at(-1)?.date).toBe(
          "2027-01-01",
        );
        const joinedAmounts = text.replace(
          "Withdrawals\n- $3.00\nMay 1, 2026 to May 31, 2026\nDeposits\n$20.00",
          "May 1, 2026 to May 31, 2026\nWithdrawals Deposits\n$20.00\n- $3.00",
        );
        expect(yield* parseBudgetPdfText(joinedAmounts)).toEqual(rows);
        const joinedDates = text
          .replace(
            "Opening balance\nTotal deposits\nTotal withdrawals\nClosing balance",
            "Opening balance $10.00\nTotal deposits + $27.00\nTotal withdrawals - $3.00\nClosing balance = $34.00",
          )
          .replace(
            "Date\nMay 2\nMay 12\nMay 25\nJun 1\n$10.00\n+ $27.00\n- $3.00\n= $34.00\nDescription\nWithdrawal\nFirst deposit\nSecond deposit\nInterest received",
            "Date Description\nMay 2 Withdrawal\nMay 12 First deposit\nMay 25 Second deposit\nJun 1 Interest received",
          );
        expect(yield* parseBudgetPdfText(joinedDates)).toEqual(rows);
        for (const broken of [
          text.replace("$20.00", "$19.00"),
          text.replace("$5.00 $32.00\n", ""),
          text.replace("Page 1 of 1", "Page 1 of 2"),
          text.replace("= $34.00", "= $35.00"),
          text.replace("May 12\n", "Jul 12\n"),
          text.replace("Jun 1\n", "Jun 30\n"),
          text.replace(
            "May 1, 2026 to May 31, 2026",
            "May 3, 2026 to May 31, 2026",
          ),
          text
            .replace("Interest received", "Third deposit")
            .replace("$2.00\nBalance", "Balance"),
        ]) {
          const error = yield* Effect.flip(parseBudgetPdfText(broken));
          expect(error.message).toContain("Could not reconcile the statement");
        }
      }),
  );

  it.effect(
    "reads explicit types in an issuer-free typed-activity layout",
    () =>
      Effect.gen(function* () {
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
        const rows = yield* parseBudgetPdfText(text);
        expect(rows.map(({ cents, type }) => ({ cents, type }))).toEqual([
          { cents: -825, type: "expense" },
          { cents: 2000, type: "transfer" },
        ]);
      }),
  );

  it.effect(
    "rejects an unsupported or partially read PDF instead of silently dropping lines",
    () =>
      Effect.gen(function* () {
        const text =
          "Date Description Amount\n2026-05-01 Coffee Shop -5.25\nUnreadable line";
        const error = yield* Effect.flip(parseBudgetPdfText(text));
        expect(error.message).toContain("Nothing was imported");
      }),
  );
});
