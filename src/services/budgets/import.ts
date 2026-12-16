import { Effect, Schema, Stream } from "effect";
import { Csv } from "effect/encoding";
import { BudgetImportError, BudgetRow, maxBudgetRows, type TransactionType } from "./schema";

const invalid = (message: string) => new BudgetImportError({ message });
const dateHeader = ["date", "description", "amount"];
const headings = [...dateHeader, "type", "category", "categories"];
const amountPattern = /^([+-]?)\$?(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;
const cents = (value: string) => {
  const money = amountPattern.exec(value.replace(/^[−–]/, "-"));
  if (!money) return NaN;
  return (money[1] === "-" ? -1 : 1) *
    (Number(money[2].replaceAll(",", "")) * 100 + Number((money[3] ?? "").padEnd(2, "0")));
};

const inferBankType = (description: string, amount: number): typeof TransactionType.Type => {
  if (amount < 0 && /^auto[-\s]+withdrawal\s+by\s+ws\s+investments$/i.test(description))
    return "investment-contribution";
  if (amount > 0 && /^direct\s+deposit\s+from\s+krak\s+consultant$/i.test(description))
    return "income";
  return "unclassified";
};

const validateRows = Effect.fn("Budgets.validateRows")(function* (rows: readonly unknown[], firstRow = 1) {
  if (rows.length === 0 || rows.length > maxBudgetRows)
    return yield* invalid(`A statement must contain 1–${maxBudgetRows} transactions.`);
  return yield* Effect.forEach(rows, (row, index) => Schema.decodeUnknownEffect(BudgetRow)(row).pipe(
    Effect.mapError(() => invalid(`Invalid date, description, amount, type or category in row ${firstRow + index}. Nothing was imported.`)),
  ));
});

export const parseBudgetCsv = Effect.fn("Budgets.parseCsv")(function* (text: string) {
  const [first, ...rows] = yield* Stream.make(text).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ ignoreEmptyLines: true })),
    Stream.take(maxBudgetRows + 2),
    Stream.runCollect,
    Effect.mapError(() => invalid("Could not read this CSV. Check quoting and column counts.")),
  );
  const header = first?.map((name) => name.trim().toLowerCase()) ?? [];
  if (!dateHeader.every((name) => header.includes(name)) ||
      header.some((name) => !headings.includes(name)) ||
      new Set(header).size !== header.length)
    return yield* invalid("CSV needs date, description and amount columns. Type and categories are optional.");
  if (header.includes("category") && header.includes("categories"))
    return yield* invalid("Use either the category or categories column, not both.");
  if (rows.some((row) => row.length !== header.length))
    return yield* invalid("Could not read this CSV. Check quoting and column counts.");
  return yield* validateRows(rows.map((row) => {
    const cell = (name: string) => row[header.indexOf(name)]?.trim() ?? "";
    const description = cell("description");
    const amount = cents(cell("amount"));
    const category = cell("category");
    const categories = cell("categories").split(";").map((value) => value.trim()).filter(Boolean);
    return {
      date: cell("date"), description, cents: amount,
      type: cell("type").toLowerCase() || inferBankType(description, amount),
      categories: category ? [category] : [...new Set(categories)],
    };
  }), 2);
});

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthNumber = (month: string) => months.indexOf(month.slice(0, 3)) + 1;
const monthDay = (value: string, year: number, endMonth: number, afterYearEnd = false) => {
  const [month, day] = value.split(/\s+/);
  const number = monthNumber(month);
  const postedYear = afterYearEnd && number === 1 && endMonth === 12 ? year + 1
    : number > endMonth + 1 ? year - 1 : year;
  return `${postedYear}-${String(number).padStart(2, "0")}-${day.padStart(2, "0")}`;
};
const entry = (
  date: string, description: string, amount: number, type: typeof TransactionType.Type = "unclassified",
) => ({
  date, description, cents: amount,
  type: type === "unclassified" ? inferBankType(description, amount) : type,
  categories: [],
});
const splitLines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const moneyLine = /^[−–+-]?\$?\d[\d,]*\.\d{2}$/;
const readMoneyColumn = (lines: readonly string[]) => {
  const amounts: number[] = [];
  for (const line of lines) {
    if (!moneyLine.test(line)) break;
    amounts.push(cents(line));
  }
  return amounts;
};
const reconciliation = (bank: string) => invalid(
  `Could not reconcile the ${bank} statement. Check that all pages are present, or export a CSV.`,
);
const statementEnd = (text: string, range: RegExp) => {
  const match = range.exec(text);
  return match ? { year: Number(match[2]), endMonth: monthNumber(match[1]) } : undefined;
};
const descriptionsFrom = (text: string, heading: string, count: number) => {
  const start = text.split(heading)[1] ?? "";
  return start.trim().split(/\r?\n\s*\r?\n/).slice(0, count).map((s) => s.trim().replace(/\s+/g, " "));
};

const parseEq = Effect.fn("Budgets.parseEq")(function* (text: string) {
  const lines = splitLines(text);
  const year = /^([A-Z][a-z]+) (\d{4}) Statement$/m.exec(text);
  const start = lines.indexOf("Date Description");
  const end = lines.indexOf("Deposits Balance");
  const opening = cents(/^Opening balance\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const closing = cents(/^Closing balance\s+=\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const deposits = cents(/^Total deposits\s+\+\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const withdrawals = cents(/^Total withdrawals\s+-\s+(\S+)$/m.exec(text)?.[1] ?? "");
  if (!year || start < 0 || end <= start) return yield* reconciliation("EQ Bank");
  const dateRows = lines.slice(start + 1, end).flatMap((line) => {
    const row = /^([A-Z][a-z]{2} \d{1,2}) (.+)$/.exec(line);
    return row ? [{ date: row[1], description: row[2] }] : [];
  });
  const balances: number[] = [];
  const credits: number[] = [];
  for (const line of lines.slice(end + 1)) {
    if (/^Page \d+ of \d+$/.test(line)) break;
    const tokens = line.split(/\s+/);
    if (tokens.length > 2 || !tokens.every((token) => moneyLine.test(token)))
      return yield* reconciliation("EQ Bank");
    balances.push(cents(tokens.at(-1) ?? ""));
    credits.push(tokens.length === 2 ? cents(tokens[0]) : 0);
  }
  const amounts = balances.map((balance, index) => balance - (balances[index - 1] ?? opening));
  if (balances.length !== dateRows.length || balances.at(-1) !== closing ||
      sum(amounts.filter((n) => n > 0)) !== deposits || -sum(amounts.filter((n) => n < 0)) !== withdrawals ||
      amounts.some((amount, index) => Math.max(0, amount) !== credits[index]))
    return yield* reconciliation("EQ Bank");
  return yield* validateRows(dateRows.map(({ date, description }, index) =>
    entry(monthDay(date, Number(year[2]), monthNumber(year[1]), true), description, amounts[index],
      /^interest received$/i.test(description) ? "income" : "unclassified"),
  ));
});

const parseNeo = Effect.fn("Budgets.parseNeo")(function* (text: string) {
  const end = statementEnd(text, /[A-Z][a-z]{2} \d{1,2}, \d{4} - ([A-Z][a-z]{2}) \d{1,2}, (\d{4})/);
  const [summary, body] = text.split(/^\s*Transactions\s*$/m);
  if (!body || !end || !summary.includes("New Amount Owing")) return yield* reconciliation("Neo");
  const summaryAmounts = splitLines(summary.split("New Amount Owing")[1] ?? "").filter((line) => moneyLine.test(line)).map(cents);
  const lines = splitLines(body);
  const dateHeading = lines.indexOf("Date Posted Date");
  const descriptionHeading = lines.indexOf("Description");
  const amountHeading = lines.indexOf("Amount");
  if (dateHeading < 0 || descriptionHeading <= dateHeading || amountHeading <= descriptionHeading)
    return yield* reconciliation("Neo");
  const dates = lines.slice(dateHeading + 1, descriptionHeading).flatMap((line) => {
    const match = /^[A-Z][a-z]{2} \d{1,2} ([A-Z][a-z]{2} \d{1,2})$/.exec(line);
    return match ? [match[1]] : [];
  });
  const descriptions = descriptionsFrom(body, "\nDescription", dates.length);
  const amounts = readMoneyColumn(lines.slice(amountHeading + 2));
  if (dates.length !== amounts.length || descriptions.length !== dates.length ||
      sum(amounts) !== summaryAmounts[0] - summaryAmounts[8])
    return yield* reconciliation("Neo");
  return yield* validateRows(dates.map((date, index) => {
    const description = descriptions[index];
    const amount = amounts[index];
    const type = /^Payment Received\b/i.test(description) && amount > 0 ? "transfer"
      : /^Interest Charged\b/i.test(description) && amount < 0 ? "expense" : "unclassified";
    return entry(monthDay(date, end.year, end.endMonth), description, amount, type);
  }));
});

const parseWealthsimple = Effect.fn("Budgets.parseWealthsimple")(function* (text: string) {
  const end = statementEnd(text, /[A-Z][a-z]{2} \d{1,2} [—–-] ([A-Z][a-z]{2}) \d{1,2}, (\d{4})/);
  const [summary, body] = text.split(/^\s*Activity\s*$/m);
  if (!body || !end) return yield* reconciliation("Wealthsimple");
  const lines = splitLines(body);
  const datesAt = lines.indexOf("TRANS. DATE POSTED DATE TYPE");
  const detailsAt = lines.indexOf("DETAILS");
  const amountsAt = lines.indexOf("AMOUNT ($CAD)");
  if (datesAt < 0 || detailsAt <= datesAt || amountsAt <= detailsAt)
    return yield* reconciliation("Wealthsimple");
  const dates = lines.slice(datesAt + 1, detailsAt).flatMap((line) => {
    const match = /^[A-Z][a-z]{2} \d{1,2} ([A-Z][a-z]{2} \d{1,2}) (.+)$/.exec(line);
    return match ? [{ date: match[1], kind: match[2] }] : [];
  });
  const descriptions = descriptionsFrom(body, "\nDETAILS", dates.length);
  // A page total can follow the amount column without a heading. Pair only
  // the dated entries, then verify both gross charges and credits.
  const amounts = readMoneyColumn(lines.slice(amountsAt + 1, amountsAt + 1 + dates.length)).map((amount) => -amount);
  const totals = splitLines(summary).filter((line) => moneyLine.test(line)).map(cents).slice(-3);
  if (dates.length !== amounts.length || descriptions.length !== dates.length ||
      -sum(amounts.filter((n) => n < 0)) !== totals[0] || -sum(amounts.filter((n) => n > 0)) !== totals[1])
    return yield* reconciliation("Wealthsimple");
  return yield* validateRows(dates.map(({ date, kind }, index) => {
    const amount = amounts[index];
    const type = /^Payment$/i.test(kind) && amount > 0 ? "transfer"
      : /^Refund\b/i.test(kind) && amount > 0 ? "refund"
      : /^(Purchase|Fee|Interest|Refund)\b/i.test(kind) && amount < 0 ? "expense" : "unclassified";
    return entry(monthDay(date, end.year, end.endMonth), descriptions[index], amount, type);
  }));
});

const pdfHeader = /^date\s+description\s+amount$/i;
export const parseBudgetPdfText = Effect.fn("Budgets.parsePdfText")(function* (text: string) {
  if (text.includes("EQ Bank") && text.includes("Activity details")) return yield* parseEq(text);
  if (text.includes("Neo Financial") && text.includes("Date Posted Date")) return yield* parseNeo(text);
  if (text.includes("Wealthsimple") && text.includes("TRANS. DATE POSTED DATE TYPE"))
    return yield* parseWealthsimple(text);
  const [header, ...body] = splitLines(text);
  if (!header || !pdfHeader.test(header))
    return yield* invalid("Unsupported PDF layout. Try a text PDF headed Date Description Amount, or export a CSV.");
  return yield* validateRows(body.filter((line) => !pdfHeader.test(line)).map((line) => {
    const row = /^(\d{4}-\d{2}-\d{2})\s+(.+?)\s+(\S+)$/.exec(line);
    if (!row) return null;
    return entry(row[1], row[2], cents(row[3]));
  }));
});
