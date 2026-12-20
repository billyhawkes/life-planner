import { DateTime, Effect, Schema, Stream } from "effect";
import { Csv } from "effect/encoding";
import { BudgetImportError, BudgetRow, maxBudgetRows, PostedDate, type TransactionType } from "./schema";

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
      type: cell("type").toLowerCase() || "unclassified",
      categories: category ? [category] : [...new Set(categories)],
    };
  }), 2);
});

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthNumber = (month: string) => months.indexOf(month.slice(0, 3)) + 1;
const isoDate = (year: string | number, month: string, day: string) =>
  `${year}-${String(monthNumber(month)).padStart(2, "0")}-${day.padStart(2, "0")}`;
const monthDay = (value: string, year: number, endMonth: number, afterYearEnd = false) => {
  const [month, day] = value.split(/\s+/);
  const number = monthNumber(month);
  const postedYear = afterYearEnd && number === 1 && endMonth === 12 ? year + 1
    : number > endMonth + 1 ? year - 1 : year;
  return isoDate(postedYear, month, day);
};
const entry = (
  date: string, description: string, amount: number, type: typeof TransactionType.Type = "unclassified",
) => ({
  date, description, cents: amount,
  type,
  categories: [],
});
const splitLines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const moneyLine = /^[−–+-]?\$?\d[\d,]*\.\d{2}$/;
// PDF text can put the sign or currency symbol in a separate item.
const printedMoney = /(?:[−–+-] *)?(?:\$ *)?\d[\d,]*\.\d{2}/.source;
const printedMoneyLine = new RegExp(`^${printedMoney}$`);
const trailingPrintedMoney = new RegExp(` (${printedMoney})$`);
const printedMoneyColumns = new RegExp(`^${printedMoney}(?: ${printedMoney})*$`);
const printedCents = (value: string) => cents(value.replaceAll(" ", ""));
const readMoneyColumn = (lines: readonly string[]) => {
  const amounts: number[] = [];
  for (const line of lines) {
    if (!printedMoneyLine.test(line)) break;
    amounts.push(printedCents(line));
  }
  return amounts;
};
const reconciliation = () => invalid(
  "Could not reconcile the statement. Check that all pages are present, or export a CSV.",
);
// Totals alone cannot detect two values exchanged between transactions.
const validatePdfRows = (
  entries: readonly { label: string; printedAmount: number; row: typeof BudgetRow.Type }[],
  visualRows: readonly string[] | undefined,
) => {
  if (visualRows) {
    let cursor = 0;
    for (const { label, printedAmount, row } of entries) {
      let matched = false;
      while (cursor < visualRows.length && !matched) {
        const line = visualRows[cursor++];
        if (!line.startsWith(`${label} `)) continue;
        const amount = trailingPrintedMoney.exec(line);
        if (!amount || printedCents(amount[1]) !== printedAmount) continue;
        const details = line.slice(label.length + 1, amount.index).trim();
        matched = details === row.description ||
          (details.startsWith(`${row.description} `) &&
            printedMoneyColumns.test(details.slice(row.description.length + 1)));
        if (matched) continue;

        let description = details;
        let next = cursor;
        while (description && row.description.startsWith(`${description} `)) {
          const continuation = visualRows[next];
          if (!continuation || /^(?:[A-Z][a-z]{2} \d{1,2}|\d{4}-\d{2}-\d{2})\b/.test(continuation))
            break;
          description += ` ${continuation}`;
          next++;
        }
        if (description === row.description) {
          cursor = next;
          matched = true;
        }
      }
      if (!matched) return Effect.fail(reconciliation());
    }
  }
  return validateRows(entries.map(({ row }) => row));
};
const statementEnd = (text: string, range: RegExp) => {
  const match = range.exec(text);
  return match ? { year: Number(match[2]), endMonth: monthNumber(match[1]) } : undefined;
};
const descriptionsFrom = (text: string, heading: string, count: number) => {
  const start = text.split(heading)[1] ?? "";
  return start.trim().split(/\r?\n\s*\r?\n/).slice(0, count).map((s) => s.trim().replace(/\s+/g, " "));
};

const parseRunningBalance = Effect.fn("Budgets.parseRunningBalance")(function* (
  text: string,
  visualRows?: readonly string[],
) {
  const lines = splitLines(text);
  const year = /^([A-Z][a-z]+) (\d{4}) Statement$/m.exec(text);
  const start = lines.indexOf("Date Description");
  const end = lines.indexOf("Deposits Balance");
  const opening = cents(/^Opening balance\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const closing = cents(/^Closing balance\s+=\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const deposits = cents(/^Total deposits\s+\+\s+(\S+)$/m.exec(text)?.[1] ?? "");
  const withdrawals = cents(/^Total withdrawals\s+-\s+(\S+)$/m.exec(text)?.[1] ?? "");
  if (!year || start < 0 || end <= start) return yield* reconciliation();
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
      return yield* reconciliation();
    balances.push(cents(tokens.at(-1) ?? ""));
    credits.push(tokens.length === 2 ? cents(tokens[0]) : 0);
  }
  const amounts = balances.map((balance, index) => balance - (balances[index - 1] ?? opening));
  if (balances.length !== dateRows.length || balances.at(-1) !== closing ||
      sum(amounts.filter((n) => n > 0)) !== deposits || -sum(amounts.filter((n) => n < 0)) !== withdrawals ||
      amounts.some((amount, index) => Math.max(0, amount) !== credits[index]))
    return yield* reconciliation();
  return yield* validatePdfRows(dateRows.map(({ date, description }, index) => ({
    label: date,
    printedAmount: balances[index],
    row: entry(monthDay(date, Number(year[2]), monthNumber(year[1]), true), description, amounts[index]),
  })), visualRows);
});

const parseRunningBalanceColumns = Effect.fn("Budgets.parseRunningBalanceColumns")(function* (
  lines: readonly string[],
  visualRows?: readonly string[],
) {
  const activity = lines.indexOf("Activity details");
  const datesAt = lines.findIndex((line, index) => index > activity && /^Date(?: Description)?$/.test(line));
  const joinedDates = lines[datesAt] === "Date Description";
  const descriptionsAt = joinedDates ? datesAt : lines.indexOf("Description", datesAt + 1);
  const withdrawalsAt = lines.findIndex((line, index) => index > descriptionsAt && /^Withdrawals(?: Deposits)?$/.test(line));
  const joinedAmounts = lines[withdrawalsAt] === "Withdrawals Deposits";
  const depositsAt = joinedAmounts ? withdrawalsAt : lines.indexOf("Deposits", withdrawalsAt + 1);
  const balanceAt = lines.indexOf("Balance", depositsAt + 1);
  const pageAt = lines.indexOf("Page 1 of 1", balanceAt + 1);
  if (activity < 0 || datesAt < 0 ||
      descriptionsAt < 0 || withdrawalsAt < 0 || depositsAt < 0 || balanceAt < 0 || pageAt < 0)
    return yield* reconciliation();

  const periodPattern = /^([A-Z][a-z]{2,8}) (\d{1,2}), (\d{4}) to ([A-Z][a-z]{2,8}) (\d{1,2}), (\d{4})$/;
  const period = lines.find((line) => periodPattern.test(line))?.match(periodPattern);
  if (!period) return yield* reconciliation();
  const [, startMonth, startDay, startYear, endMonth, endDay, endYear] = period;
  const start = isoDate(startYear, startMonth, startDay);
  const end = isoDate(endYear, endMonth, endDay);
  if (!Schema.is(PostedDate)(start) || !Schema.is(PostedDate)(end) || start > end ||
      Number(endYear) - Number(startYear) > 1)
    return yield* reconciliation();
  const dayAfterEnd = DateTime.formatIsoDate(DateTime.add(DateTime.makeUnsafe(end), { days: 1 }));

  // The extractor can put the summary amounts after the dates, and some
  // deposit amounts on the same line as their running balance.
  const datePattern = /^[A-Z][a-z]{2} \d{1,2}$/;
  const parseAmounts = (values: readonly string[]) => values
    .map((line) => line.replace(/^([+=−–-])\s+/, "$1").replace(/^=/, ""))
    .filter((line) => moneyLine.test(line)).map(cents);
  const amountColumn = (start: number, end: number) => parseAmounts(lines.slice(start, end));
  const summary = joinedDates
    ? parseAmounts(lines.slice(0, activity).flatMap((line) => {
      const match = /^(?:Opening balance|Total deposits|Total withdrawals|Closing balance) (.+)$/.exec(line);
      return match ? [match[1]] : [];
    }))
    : amountColumn(datesAt + 1, descriptionsAt);
  const [opening, deposits, withdrawals, closing] = summary;
  const footerAt = lines.indexOf("Questions?", descriptionsAt + 1);
  const bodyEnd = footerAt >= 0 && footerAt < withdrawalsAt ? footerAt : withdrawalsAt;
  const joinedRows = joinedDates ? lines.slice(datesAt + 1, bodyEnd).flatMap((line) => {
    const match = /^([A-Z][a-z]{2} \d{1,2}) (.+)$/.exec(line);
    return match ? [{ date: match[1], description: match[2] }] : [];
  }) : [];
  const dates = joinedDates ? joinedRows.map(({ date }) => date)
    : lines.slice(datesAt + 1, descriptionsAt).filter((line) => datePattern.test(line));
  const descriptions = joinedDates ? joinedRows.map(({ description }) => description)
    : lines.slice(descriptionsAt + 1, bodyEnd).filter((line) => line !== period[0]);
  const balanceRows = lines.slice(balanceAt + 1, pageAt).map((line) => line.split(/\s+/));
  if (summary.length !== 4 || descriptions.length !== dates.length || balanceRows.length !== dates.length ||
      balanceRows.some((tokens) => tokens.length > 2 || !tokens.every((token) => moneyLine.test(token))))
    return yield* reconciliation();

  const balances = balanceRows.map((tokens) => cents(tokens.at(-1) ?? ""));
  const amounts = balances.map((balance, index) => balance - (balances[index - 1] ?? opening));
  const debits = amounts.filter((amount) => amount < 0);
  const separateCredits = amounts.filter((amount, index) => amount > 0 && balanceRows[index].length === 1);
  const matches = (expected: readonly number[], actual: readonly number[]) =>
    expected.length === actual.length && expected.every((amount, index) => amount === actual[index]);
  const combinedColumn = joinedAmounts ? amountColumn(withdrawalsAt + 1, balanceAt) : [];
  const depositColumn = joinedAmounts ? combinedColumn.filter((amount) => amount >= 0) : amountColumn(depositsAt + 1, balanceAt);
  const withdrawalColumn = joinedAmounts ? combinedColumn.filter((amount) => amount < 0) : amountColumn(withdrawalsAt + 1, depositsAt);
  const isInterestCredit = (amount: number, index: number) =>
    amount > 0 && /^Interest received$/i.test(descriptions[index]);
  // The sidebar's interest total can appear at the end of the deposits column.
  const interest = sum(amounts.filter(isInterestCredit));
  if (lines.slice(descriptionsAt + 1, withdrawalsAt).includes("Total interest earned") &&
      depositColumn.length === separateCredits.length + 1 && interest > 0 && depositColumn.at(-1) === interest)
    depositColumn.pop();
  if (balances.at(-1) !== closing || sum(debits) !== withdrawals ||
      sum(amounts.filter((amount) => amount > 0)) !== deposits ||
      !matches(debits, withdrawalColumn) ||
      !matches(separateCredits, depositColumn) ||
      balanceRows.some((tokens, index) => tokens.length === 2 && (amounts[index] <= 0 || cents(tokens[0]) !== amounts[index])))
    return yield* reconciliation();

  const years = [...new Set([startYear, endYear, dayAfterEnd.slice(0, 4)])];
  const rows = [];
  for (const [index, date] of dates.entries()) {
    const [month, day] = date.split(" ");
    const description = descriptions[index];
    const amount = amounts[index];
    const postedDates = years.map((year) => isoDate(year, month, day)).filter((posted) =>
      Schema.is(PostedDate)(posted) && ((posted >= start && posted <= end) ||
        (posted === dayAfterEnd && isInterestCredit(amount, index))),
    );
    if (postedDates.length !== 1) return yield* reconciliation();
    rows.push({ label: date, printedAmount: balances[index], row: entry(postedDates[0], description, amount) });
  }
  return yield* validatePdfRows(rows, visualRows);
});

const parseBalanceSummaryColumns = Effect.fn("Budgets.parseBalanceSummaryColumns")(function* (
  text: string,
  visualRows?: readonly string[],
) {
  const end = statementEnd(text, /[A-Z][a-z]{2} \d{1,2}, \d{4} - ([A-Z][a-z]{2}) \d{1,2}, (\d{4})/);
  const [summary, ...sections] = text.split(/^[ \t]*Transactions[ \t]*\r?$/m);
  if (!sections.length || !end || !summary.includes("New Amount Owing")) return yield* reconciliation();
  // A missing page can contain offsetting transactions and leave the net total unchanged.
  const pageNumbers = [...text.matchAll(/^[ \t]*Page (\d+) of (\d+)[ \t]*\r?$/gmi)];
  if (pageNumbers.some(([, page, total], index) => Number(page) !== index + 1 || Number(total) !== pageNumbers.length))
    return yield* reconciliation();
  const summaryAmounts = splitLines(summary.split("New Amount Owing")[1] ?? "").filter((line) => moneyLine.test(line)).map(cents);
  const rows = [];
  for (const body of sections) {
    const lines = splitLines(body);
    const dateHeading = lines.indexOf("Date Posted Date");
    // Other statement sections can also be titled "Transactions", but don't
    // contain the posted-date table for this balance summary.
    if (dateHeading < 0) continue;
    const descriptionHeading = lines.indexOf("Description");
    const amountHeading = lines.indexOf("Amount");
    if (descriptionHeading <= dateHeading || amountHeading <= descriptionHeading)
      return yield* reconciliation();
    const dates = lines.slice(dateHeading + 1, descriptionHeading).flatMap((line) => {
      const match = /^[A-Z][a-z]{2} \d{1,2} ([A-Z][a-z]{2} \d{1,2})$/.exec(line);
      return match ? [{ label: line, posted: match[1] }] : [];
    });
    const descriptionColumn = body.split(/^[ \t]*Amount[ \t]*\r?$/m, 1)[0];
    const descriptions = descriptionsFrom(descriptionColumn, "\nDescription", dates.length);
    const amounts = readMoneyColumn(lines.slice(amountHeading + 2));
    if (!dates.length || dates.length !== amounts.length || descriptions.length !== dates.length)
      return yield* reconciliation();
    rows.push(...dates.map(({ label, posted }, index) => ({
      label,
      printedAmount: amounts[index],
      row: entry(monthDay(posted, end.year, end.endMonth), descriptions[index], amounts[index]),
    })));
  }
  if (sum(rows.map(({ row }) => row.cents)) !== summaryAmounts[0] - summaryAmounts[8])
    return yield* reconciliation();
  return yield* validatePdfRows(rows, visualRows);
});

const parseTypedActivityColumns = Effect.fn("Budgets.parseTypedActivityColumns")(function* (
  text: string,
  visualRows?: readonly string[],
) {
  const end = statementEnd(text, /[A-Z][a-z]{2} \d{1,2} [—–-] ([A-Z][a-z]{2}) \d{1,2}, (\d{4})/);
  const [summary, body] = text.split(/^\s*Activity\s*$/m);
  if (!body || !end) return yield* reconciliation();
  const lines = splitLines(body);
  const datesAt = lines.indexOf("TRANS. DATE POSTED DATE TYPE");
  const detailsAt = lines.indexOf("DETAILS");
  const amountsAt = lines.indexOf("AMOUNT ($CAD)");
  if (datesAt < 0 || detailsAt <= datesAt || amountsAt <= detailsAt)
    return yield* reconciliation();
  const dates = lines.slice(datesAt + 1, detailsAt).flatMap((line) => {
    const match = /^[A-Z][a-z]{2} \d{1,2} ([A-Z][a-z]{2} \d{1,2}) (.+)$/.exec(line);
    return match ? [{ label: line, date: match[1], kind: match[2] }] : [];
  });
  const descriptions = descriptionsFrom(body, "\nDETAILS", dates.length);
  // A page total can follow the amount column without a heading. Pair only
  // the dated entries, then verify both gross charges and credits.
  const amounts = readMoneyColumn(lines.slice(amountsAt + 1, amountsAt + 1 + dates.length)).map((amount) => -amount);
  const totals = splitLines(summary).filter((line) => moneyLine.test(line)).map(cents).slice(-3);
  if (dates.length !== amounts.length || descriptions.length !== dates.length ||
      -sum(amounts.filter((n) => n < 0)) !== totals[0] || -sum(amounts.filter((n) => n > 0)) !== totals[1])
    return yield* reconciliation();
  return yield* validatePdfRows(dates.map(({ label, date, kind }, index) => {
    const amount = amounts[index];
    const type = /^Payment$/i.test(kind) && amount > 0 ? "transfer"
      : /^Refund\b/i.test(kind) && amount > 0 ? "refund"
      : /^(Purchase|Fee|Interest|Refund)\b/i.test(kind) && amount < 0 ? "expense" : "unclassified";
    return {
      label,
      printedAmount: -amount,
      row: entry(monthDay(date, end.year, end.endMonth), descriptions[index], amount, type),
    };
  }), visualRows);
});

const pdfHeader = /^date\s+description\s+amount$/i;
export const parseBudgetPdfText = Effect.fn("Budgets.parsePdfText")(function* (
  text: string,
  visualRows?: readonly string[],
) {
  const lines = splitLines(text);
  if (lines.includes("Date Description") && lines.includes("Deposits Balance"))
    return yield* parseRunningBalance(text, visualRows);
  if (lines.includes("Activity details") && lines.includes("Balance") &&
      lines.some((line) => /^Opening balance(?: |$)/.test(line)))
    return yield* parseRunningBalanceColumns(lines, visualRows);
  if (lines.includes("Date Posted Date") && text.includes("New Amount Owing"))
    return yield* parseBalanceSummaryColumns(text, visualRows);
  if (lines.includes("TRANS. DATE POSTED DATE TYPE") && lines.includes("AMOUNT ($CAD)"))
    return yield* parseTypedActivityColumns(text, visualRows);
  const [header, ...body] = visualRows?.filter(Boolean) ?? lines;
  if (!header || !pdfHeader.test(header))
    return yield* invalid("Unsupported PDF layout. Try a text PDF headed Date Description Amount, or export a CSV.");
  return yield* validateRows(body.filter((line) => !pdfHeader.test(line)).map((line) => {
    const row = /^(\d{4}-\d{2}-\d{2})\s+(.+?)\s+(\S+)$/.exec(line);
    if (!row) return null;
    return entry(row[1], row[2], cents(row[3]));
  }));
});
