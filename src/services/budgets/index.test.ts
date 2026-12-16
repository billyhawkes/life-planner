import { expect, it } from "bun:test";
import { Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";
import { DatabaseTest } from "@/db";
import { Budgets } from "./index";

it.skipIf(!process.env.TEST_DATABASE_URL)("deduplicates copied assets and flags overlap without merging repeated purchases", () =>
  Effect.runPromise(Effect.gen(function* () {
    const budgets = yield* Budgets;
    const sql = yield* SqlClient.SqlClient;
    const account = `budgets-test-${crypto.randomUUID()}`;
    yield* Effect.addFinalizer(() =>
      sql`DELETE FROM budget_accounts WHERE name IN (${account}, ${`${account}-renamed`})`.pipe(Effect.orDie),
    );
    const row = {
      date: "2026-11-08", description: "Sample purchase", cents: -100,
      type: "expense" as const, categories: ["Software", "Subscription"],
    };
    const details = { name: account, notes: "Statement notes", url: "https://example.com/statements", logoAssetId: null };
    const created = yield* budgets.createAccount(details);
    if (Option.isNone(created)) throw new Error("Expected account to be created");
    expect((yield* budgets.listAccounts({})).find(({ id }) => id === created.value.id)).toEqual(created.value);
    expect(yield* budgets.createAccount({ ...details, name: account.toUpperCase() })).toEqual(Option.none());
    const input = { accountId: created.value.id, assetId: crypto.randomUUID(), hash: "a".repeat(64), rows: [row, row] };
    const missing = yield* Effect.flip(budgets.applyImport({ ...input, accountId: crypto.randomUUID() }));
    expect(missing._tag).toBe("BudgetImportError");
    expect(yield* budgets.applyImport(input)).toEqual({ imported: 2, alreadyImported: false });
    const renamed = { name: `${account}-renamed`, notes: null, url: "https://example.com/updated", logoAssetId: crypto.randomUUID() };
    expect(yield* budgets.updateAccount({ accountId: input.accountId, details: renamed }))
      .toEqual(Option.some({ id: input.accountId, ...renamed }));
    const copy = { ...input, assetId: crypto.randomUUID() };
    expect(yield* budgets.applyImport(copy)).toEqual({ imported: 0, alreadyImported: true });
    const overlap = yield* budgets.preview({ ...copy, hash: "b".repeat(64) });
    expect(overlap.alreadyImported).toBe(false);
    expect(overlap.rows.map(({ possibleDuplicate }) => possibleDuplicate)).toEqual([true, true]);
    expect(overlap.rows.map(({ categories }) => categories)).toEqual([row.categories, row.categories]);
    const imported = (yield* budgets.list({})).filter((row) => row.account === renamed.name);
    expect(imported.map(({ categories }) => categories)).toEqual([row.categories, row.categories]);
    expect(imported.map(({ accountLogoAssetId }) => accountLogoAssetId)).toEqual([renamed.logoAssetId, renamed.logoAssetId]);
    yield* budgets.updateAccount({ accountId: input.accountId, details: { ...renamed, logoAssetId: null } });
    expect((yield* budgets.list({})).filter((row) => row.account === renamed.name)
      .map(({ accountLogoAssetId }) => accountLogoAssetId)).toEqual([null, null]);
  }).pipe(
    Effect.scoped,
    Effect.provide(Budgets.baseLayer.pipe(Layer.provideMerge(DatabaseTest))),
  )),
);
