import { describe, it, expect } from "@effect/vitest";
import { Effect } from "effect";
import { readStatementPdf } from "./pdf";

const statementPdf = (
  lines: readonly [x: number, y: number, text: string][],
  rotation: 0 | 90 = 0,
) => {
  // Keep the text in the same displayed position even when the page is rotated.
  const content = lines
    .map(([x, y, text]) => {
      const position =
        rotation === 90 ? `0 1 -1 0 ${792 - y} ${x} Tm` : `${x} ${y} Td`;
      return `BT /F1 12 Tf ${position} (${text}) Tj ET`;
    })
    .join("\n");
  const page =
    rotation === 90
      ? "/MediaBox [0 0 792 612] /Rotate 90"
      : "/MediaBox [0 0 612 792]";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R ${page} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
};

const balanceStatement = (
  reverseAmounts: boolean,
  continuation: readonly string[] = [],
) => {
  const amounts: [number, number, string][] = [
    [450, 500, "- $8.25"],
    [450, 450, "20.00"],
  ];
  return statementPdf([
    [60, 750, "Nov 1, 2026 - Nov 30, 2026"],
    [60, 730, "New Amount Owing"],
    ...Array.from({ length: 9 }, (_, index): [number, number, string] => [
      60,
      710 - 16 * index,
      index === 0 ? "11.75" : "0.00",
    ]),
    [60, 560, "Transactions"],
    [60, 530, "Date Posted Date"],
    [60, 500, "Nov 1 Nov 2"],
    [60, 450, "Nov 3 Nov 4"],
    [220, 530, "Description"],
    [220, 500, "Coffee Shop"],
    ...continuation.map((text, index): [number, number, string] => [
      220,
      487 - index * 13,
      text,
    ]),
    [220, 450, "Payment Received"],
    [450, 530, "Amount"],
    [450, 515, "CAD"],
    ...(reverseAmounts ? amounts.reverse() : amounts),
  ]);
};

describe("Budget statement PDFs", () => {
  it.effect.each([0, 90] as const)(
    "reads a table drawn in column order with page rotation %i",
    (rotation) =>
      Effect.gen(function* () {
        const pdf = statementPdf(
          [
            [60, 700, "Date"],
            [60, 680, "2026-12-01"],
            [60, 660, "2026-12-02"],
            [180, 700, "Description"],
            [180, 680, "Coffee beans"],
            [180, 660, "Deposit"],
            [400, 700, "Amount"],
            [400, 680, "-12.34"],
            [400, 660, "50.00"],
          ],
          rotation,
        );
        expect(yield* readStatementPdf(pdf)).toMatchObject([
          { date: "2026-12-01", description: "Coffee beans", cents: -1234 },
          { date: "2026-12-02", description: "Deposit", cents: 5000 },
        ]);
      }),
  );

  it.effect(
    "checks column-based transactions against the visible rows even when the total matches",
    () =>
      Effect.gen(function* () {
        expect(yield* readStatementPdf(balanceStatement(false))).toMatchObject([
          { date: "2026-11-02", description: "Coffee Shop", cents: -825 },
          { date: "2026-11-04", description: "Payment Received", cents: 2000 },
        ]);
        const error = yield* Effect.flip(
          readStatementPdf(balanceStatement(true)),
        );
        expect(error.message).toContain("Could not reconcile the statement");
      }),
  );

  it.effect("accepts a description that wraps across three visible lines", () =>
    Effect.gen(function* () {
      const statement = balanceStatement(false, ["FCY PURCHASE", "USD 6.12"]);
      expect(yield* readStatementPdf(statement)).toMatchObject([
        {
          date: "2026-11-02",
          description: "Coffee Shop FCY PURCHASE USD 6.12",
          cents: -825,
        },
        { date: "2026-11-04", description: "Payment Received", cents: 2000 },
      ]);
    }),
  );

  it.effect("rejects an unreadable PDF", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        readStatementPdf(new TextEncoder().encode("not a PDF")),
      );
      expect(error.message).toContain("Could not read this PDF");
    }),
  );
});
