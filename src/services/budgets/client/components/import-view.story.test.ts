import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import type { BudgetPreview } from "@/services/budgets/schema";
import { BudgetImportView } from "./import-view";

const budget = Story.make(BudgetImportView, {
  search: { tab: "accounts" },
  currentMonth: "2026-11",
  review: false,
  create: null,
}).pipe(Effect.map((story) => story.keepPending("accounts")));

const accountId = "49b39a22-d642-4fba-8856-ef311c454180";
const matchId = "c67c07e2-017d-49de-8ac2-c19bf3428d7b";
const row = { date: "2026-11-05", description: "Coffee", cents: -450, categories: [] };
const preview: BudgetPreview = {
  accountId,
  account: "Credit card",
  assetId: "627191a0-68a5-4192-b093-81329de79446",
  hash: "a".repeat(64),
  confirmationId: "5e2aa9ee-c7f2-4188-ac9c-5ce6d34c8454",
  matchGroups: [[{ ...row, id: matchId, type: "expense", categories: ["Dining"] }]],
  rows: [{ ...row, type: "unclassified", matchGroup: 0 }],
};

it.effect("keeps the account form intact until the statement dialog exits", () =>
  Effect.gen(function* () {
    const story = yield* budget;
    story.send({ _tag: "OpenAccount" })
      .keepPending("library")
      .send({ _tag: "AccountField", field: "name", value: "Savings" })
      .send({ _tag: "CloseStatement" });

    expect(story.model.statementOpen).toBe(false);
    expect(story.model.accountOnly).toBe(true);
    expect(story.model.accountDraft?.name).toBe("Savings");

    story.send({ _tag: "StatementExited" });
    expect(story.model.accountDraft).toBeNull();
  }),
);

it.effect("retains the account details selection until exit", () =>
  Effect.gen(function* () {
    const story = yield* budget;
    story.send({ _tag: "AccountDetails", id: accountId }).send({ _tag: "CloseAccountDetails" });
    expect(story.model.accountDetailsClosing).toBe(true);
    expect(story.model.accountDetailsId).toBe(accountId);

    story.send({ _tag: "AccountDetailsExited" });
    expect(story.model.accountDetailsId).toBeNull();
  }),
);

it.effect("applies an edit without removing the closing editor's draft", () =>
  Effect.gen(function* () {
    const story = yield* budget;
    story.send({ _tag: "Previewed", preview })
      .resolve(Router.Push, "navigated")
      .send({ _tag: "EditRow", index: 0 })
      .send({ _tag: "Classify", type: "expense" })
      .send({ _tag: "ApplyEdit" });

    expect(story.model.editorClosing).toBe(true);
    expect(story.model.editing?.type).toBe("expense");
    expect(story.model.preview?.rows[0]?.type).toBe("expense");

    story.send({ _tag: "EditorExited" });
    expect(story.model.editing).toBeNull();
  }),
);

it.effect("fills missing types without replacing saved categories or changing an existing type", () =>
  Effect.gen(function* () {
    const story = yield* budget;
    const dining = { ...row, categories: ["Dining"] };
    story.send({ _tag: "Previewed", preview: {
      ...preview,
      matchGroups: [
        [{ ...dining, id: matchId, type: "unclassified" }],
        [{ ...dining, id: "b3f55242-1e98-481f-9468-26eaa95a30de", type: "unclassified" }],
        [{ ...row, id: "79f9d19b-82fb-461f-9a04-348ba071b411", type: "transfer" }],
      ],
      rows: [
        { ...dining, type: "expense", matchGroup: 0 },
        { ...row, type: "expense", matchGroup: 1 },
        { ...dining, type: "expense", matchGroup: 2 },
      ],
    } })
      .resolve(Router.Push, "navigated")
      .send({ _tag: "CompareDuplicates", index: 0 });

    expect(story.model.excluded).toEqual([1, 2]);
    expect(story.model.comparison?.targets).toEqual([matchId]);
  }),
);

it.effect("assigns each saved match once and keeps the comparison intact until exit", () =>
  Effect.gen(function* () {
    const story = yield* budget;
    const secondId = "b3f55242-1e98-481f-9468-26eaa95a30de";
    story.send({ _tag: "Previewed", preview: {
      ...preview,
      matchGroups: [[
        { ...row, id: matchId, type: "expense" },
        { ...row, id: secondId, type: "expense" },
      ]],
      rows: [
        { ...row, type: "expense", categories: ["Software"], matchGroup: 0 },
        { ...row, type: "expense", categories: ["Dining"], matchGroup: 0 },
        { ...row, type: "unclassified", matchGroup: null },
      ],
    } })
      .resolve(Router.Push, "navigated")
      .send({ _tag: "CompareDuplicates", index: 0 });
    const comparison = story.model.comparison;
    expect(comparison?.targets).toEqual([matchId]);
    expect(story.model.targets).toEqual({ 0: "fill-missing", 1: "fill-missing" });
    expect(story.model.excluded).toEqual([]);

    story.send({ _tag: "CloseComparison" });
    expect(story.model.comparisonClosing).toBe(true);
    expect(story.model.comparison).toEqual(comparison);

    story.send({ _tag: "ComparisonExited" });
    expect(story.model.comparison).toBeNull();
    story.send({ _tag: "CompareDuplicates", index: 1 });
    expect(story.model.comparison?.targets).toEqual([secondId]);
  }),
);
