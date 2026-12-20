import { Effect, Semaphore, Stream } from "effect";
import { getResolvedPDFJS } from "unpdf";
import { parseBudgetPdfText } from "./import";
import { BudgetImportError, maxBudgetBytes } from "./schema";

const unreadable = () =>
  new BudgetImportError({
    message: "Could not read this PDF. Try a text PDF or export a CSV.",
  });
const tooLarge = () =>
  new BudgetImportError({ message: "The extracted statement is too large." });
const utf8 = new TextEncoder();
const maxPdfTextItems = 100_000;
const extractionSlots = Semaphore.makeUnsafe(2);

type TextItem = {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly fontSize: number;
  readonly endOfLine: boolean;
};

const joinRow = (items: readonly TextItem[]) => {
  let right = Infinity;
  let text = "";
  for (const item of items) {
    if (item.x - right > 1) text += " ";
    text += item.text;
    right = item.x + item.width;
  }
  return text.trim().replace(/\s+/g, " ");
};

const visualRows = (items: readonly TextItem[]) => {
  const sorted = items
    .filter((item) => item.text.trim())
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row && item.y - row[0].y <= 2) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => joinRow(row.sort((a, b) => a.x - b.x)));
};

const contentOrder = (items: readonly TextItem[]) => {
  let text = "";
  let previous: TextItem | undefined;
  for (const item of items) {
    if (item.text.trim()) {
      if (
        previous &&
        text.endsWith("\n") &&
        item.y - previous.y > 1.6 * Math.max(previous.fontSize, item.fontSize)
      )
        text += "\n";
      previous = item;
    }
    text += item.text;
    if (item.endOfLine) text += "\n";
  }
  return text
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " "))
    .join("\n");
};

export const readStatementPdf = Effect.fn("Budgets.readStatementPdf")(
  function* (bytes: Uint8Array) {
    const { getDocument } = yield* Effect.tryPromise({
      try: getResolvedPDFJS,
      catch: unreadable,
    });
    const task = yield* Effect.acquireRelease(
      Effect.try({
        try: () =>
          getDocument({
            data: bytes,
            stopAtErrors: true,
            useSystemFonts: true,
          }),
        catch: unreadable,
      }),
      (task) =>
        Effect.tryPromise({
          try: () => task.destroy(),
          catch: unreadable,
        }).pipe(Effect.ignore),
    );
    const pdf = yield* Effect.tryPromise({
      try: () => task.promise,
      catch: unreadable,
    });
    const content: string[] = [];
    const rows: string[] = [];
    let textBytes = 0;
    let itemCount = 0;
    for (let page = 1; page <= pdf.numPages; page++) {
      const pageProxy = yield* Effect.tryPromise({
        try: () => pdf.getPage(page),
        catch: unreadable,
      });
      // Group text by where it is displayed, including the page's rotation.
      const viewport = pageProxy.getViewport({ scale: 1 });
      const scale = Math.hypot(viewport.transform[0], viewport.transform[1]);
      const items: TextItem[] = [];
      yield* Stream.fromReadableStream({
        evaluate: () => pageProxy.streamTextContent(),
        onError: unreadable,
      }).pipe(
        Stream.runForEach(({ items: chunk }) =>
          Effect.gen(function* () {
            for (const item of chunk) {
              if (!("str" in item)) continue;
              itemCount++;
              if (
                item.str.length > maxBudgetBytes - textBytes ||
                itemCount > maxPdfTextItems
              )
                return yield* tooLarge();
              textBytes += utf8.encode(item.str).length + 1;
              if (textBytes > maxBudgetBytes) return yield* tooLarge();
              const [, , c, d, pdfX, pdfY] = item.transform;
              const [x, y] = viewport.convertToViewportPoint(pdfX, pdfY);
              items.push({
                text: item.str,
                x,
                y,
                width: item.width * scale,
                fontSize: Math.hypot(c, d) * scale,
                endOfLine: item.hasEOL,
              });
            }
          }),
        ),
      );
      content.push(contentOrder(items));
      rows.push(...visualRows(items), "");
      pageProxy.cleanup();
    }
    if (!rows.some(Boolean)) return yield* unreadable();
    return yield* parseBudgetPdfText(content.join("\n"), rows);
  },
  Effect.scoped,
  (effect) => extractionSlots.withPermit(effect),
  Effect.timeoutOrElse({
    duration: "10 seconds",
    orElse: () =>
      Effect.fail(
        new BudgetImportError({
          message:
            "Reading this PDF took too long. Try a smaller statement or export a CSV.",
        }),
      ),
  }),
);
