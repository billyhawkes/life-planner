import { it, expect } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";
import { BunServices } from "@effect/platform-bun";
import { DatabaseTest } from "@/db/test";
import { Budgets } from "./index";
import type { BudgetConfirmation, BudgetRow } from "./schema";

type Confirmation = typeof BudgetConfirmation.Type;
type SelectedRow = Omit<Confirmation["rows"][number], "sourceIndex">;
const confirm = (
  budgets: Budgets["Service"],
  input: Omit<Confirmation, "rows"> & { rows: readonly SelectedRow[] },
  sourceRows: readonly (typeof BudgetRow.Type)[] = input.rows,
) =>
  budgets.applyImport(
    {
      ...input,
      rows: input.rows.map((row, sourceIndex) => ({ ...row, sourceIndex })),
    },
    sourceRows,
  );

it.effect(
  "deduplicates copied assets and flags overlap without merging repeated purchases",
  () =>
    Effect.gen(function* () {
      const budgets = yield* Budgets;
      const sql = yield* SqlClient.SqlClient;
      const account = `budgets-test-${crypto.randomUUID()}`;
      yield* Effect.addFinalizer(() =>
        sql`DELETE FROM budget_accounts WHERE name IN (${account}, ${`${account}-renamed`})`.pipe(
          Effect.orDie,
        ),
      );
      const row = {
        date: "2026-11-08",
        description: "Sample purchase",
        cents: -100,
        type: "expense" as const,
        categories: ["Software", "Subscription"],
      };
      const details = {
        name: account,
        notes: "Statement notes",
        url: "https://example.com/statements",
        logoAssetId: null,
      };
      const created = yield* budgets.createAccount(details);
      if (Option.isNone(created))
        throw new Error("Expected account to be created");
      expect(
        (yield* budgets.listAccounts({})).find(
          ({ id }) => id === created.value.id,
        ),
      ).toEqual(created.value);
      expect(
        yield* budgets.createAccount({
          ...details,
          name: account.toUpperCase(),
        }),
      ).toEqual(Option.none());
      const input = {
        accountId: created.value.id,
        confirmationId: crypto.randomUUID(),
        assetId: crypto.randomUUID(),
        hash: "a".repeat(64),
        rows: [row, row],
      };
      const missing = yield* Effect.flip(
        confirm(budgets, { ...input, accountId: crypto.randomUUID() }),
      );
      expect(missing._tag).toBe("BudgetImportError");
      expect(yield* confirm(budgets, input)).toEqual({
        imported: 2,
        updated: 0,
        skipped: 0,
      });
      const renamed = {
        name: `${account}-renamed`,
        notes: null,
        url: "https://example.com/updated",
        logoAssetId: crypto.randomUUID(),
      };
      expect(
        yield* budgets.updateAccount({
          accountId: input.accountId,
          details: renamed,
        }),
      ).toEqual(Option.some({ id: input.accountId, ...renamed }));
      expect(yield* confirm(budgets, input)).toEqual({
        imported: 2,
        updated: 0,
        skipped: 0,
      });
      const copy = {
        ...input,
        assetId: crypto.randomUUID(),
        confirmationId: crypto.randomUUID(),
      };
      expect(yield* confirm(budgets, copy)).toEqual({
        imported: 0,
        updated: 0,
        skipped: 2,
      });
      const overlap = yield* budgets.preview({ ...copy, hash: "b".repeat(64) });
      expect(overlap.rows.map(({ matchGroup }) => matchGroup)).toEqual([0, 0]);
      expect(overlap.matchGroups.map((matches) => matches.length)).toEqual([2]);
      expect(overlap.rows.map(({ categories }) => categories)).toEqual([
        row.categories,
        row.categories,
      ]);
      const imported = (yield* budgets.list({})).filter(
        (row) => row.account === renamed.name,
      );
      expect(imported.map(({ categories }) => categories)).toEqual([
        row.categories,
        row.categories,
      ]);
      expect(
        imported.map(({ accountLogoAssetId }) => accountLogoAssetId),
      ).toEqual([renamed.logoAssetId, renamed.logoAssetId]);
      yield* budgets.updateAccount({
        accountId: input.accountId,
        details: { ...renamed, logoAssetId: null },
      });
      expect(
        (yield* budgets.list({}))
          .filter((row) => row.account === renamed.name)
          .map(({ accountLogoAssetId }) => accountLogoAssetId),
      ).toEqual([null, null]);

      const statement = {
        ...copy,
        confirmationId: crypto.randomUUID(),
        rows: [row, row, row],
      };
      const partial = yield* budgets.preview(statement);
      expect(partial.rows.map(({ matchGroup }) => matchGroup)).toEqual([
        0,
        0,
        null,
      ]);
      const selection = { ...statement, rows: [{ ...row, sourceIndex: 2 }] };
      expect(yield* budgets.applyImport(selection, statement.rows)).toEqual({
        imported: 1,
        updated: 0,
        skipped: 0,
      });
      expect(
        yield* budgets.applyImport(
          { ...selection, confirmationId: crypto.randomUUID() },
          statement.rows,
        ),
      ).toEqual({ imported: 0, updated: 0, skipped: 1 });
      expect(
        (yield* budgets.preview(statement)).rows.map(
          ({ matchGroup }) => matchGroup,
        ),
      ).toEqual([0, 0, 0]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Budgets.baseLayer.pipe(
          Layer.provideMerge(DatabaseTest),
          Layer.provide(BunServices.layer),
        ),
      ),
    ),
);

it.effect(
  "updates only an explicitly chosen match and adds new rows atomically",
  () =>
    Effect.gen(function* () {
      const budgets = yield* Budgets;
      const sql = yield* SqlClient.SqlClient;
      const name = `budgets-test-${crypto.randomUUID()}`;
      yield* Effect.addFinalizer(() =>
        sql`DELETE FROM budget_accounts WHERE name = ${name}`.pipe(
          Effect.orDie,
        ),
      );
      const account = yield* budgets.createAccount({
        name,
        notes: null,
        url: null,
        logoAssetId: null,
      });
      if (Option.isNone(account))
        throw new Error("Expected account to be created");
      const row = {
        date: "2026-11-08",
        description: "Sample purchase",
        cents: -100,
        type: "expense" as const,
        categories: ["Shopping"],
      };
      const otherRow = { ...row, description: "New purchase" };
      const input = {
        accountId: account.value.id,
        confirmationId: crypto.randomUUID(),
        assetId: crypto.randomUUID(),
        hash: "a".repeat(64),
        rows: [row, otherRow],
      };
      yield* confirm(budgets, {
        ...input,
        confirmationId: crypto.randomUUID(),
        rows: [row, row],
      });
      const preview = yield* budgets.preview(input);
      expect(preview.rows.map(({ matchGroup }) => matchGroup)).toEqual([
        0,
        null,
      ]);
      const target = preview.matchGroups[0]?.[1];
      if (!target) throw new Error("Expected a saved match");

      const correction = {
        ...row,
        updateMatch: target,
        type: "transfer" as const,
        categories: ["Transfers"],
      };
      const forAccount = () =>
        budgets
          .list({})
          .pipe(
            Effect.map((rows) =>
              rows.filter((entry) => entry.account === name),
            ),
          );
      const before = yield* forAccount();
      expect(
        (yield* Effect.flip(
          confirm(budgets, {
            ...input,
            rows: [{ ...otherRow, updateMatch: target }],
          }),
        ))._tag,
      ).toBe("BudgetImportError");
      expect(
        (yield* Effect.flip(
          confirm(budgets, { ...input, rows: [correction, correction] }),
        ))._tag,
      ).toBe("BudgetImportError");
      // A failed insert must roll back the update.
      expect(
        (yield* Effect.flip(
          confirm(budgets, {
            ...input,
            rows: [correction, { ...otherRow, cents: 0 }],
          }),
        ))._tag,
      ).toBe("SqlError");
      expect(yield* forAccount()).toEqual(before);
      expect(
        yield* confirm(budgets, {
          ...input,
          rows: [correction, otherRow, row],
        }),
      ).toEqual({ imported: 1, updated: 1, skipped: 1 });
      const saved = yield* forAccount();
      expect(saved).toHaveLength(3);
      expect(saved.find(({ id }) => id === target.id)).toMatchObject({
        type: "transfer",
        categories: ["Transfers"],
      });
      expect(
        saved.find(
          ({ description, id }) =>
            description === row.description && id !== target.id,
        ),
      ).toMatchObject({ type: "expense", categories: ["Shopping"] });
      expect(
        yield* Effect.flip(
          confirm(budgets, {
            ...input,
            confirmationId: crypto.randomUUID(),
            rows: [correction],
          }),
        ),
      ).toMatchObject({
        _tag: "BudgetImportError",
        message: expect.stringContaining("changed after preview"),
      });
      expect(yield* forAccount()).toEqual(saved);
      const duplicate = {
        ...input,
        confirmationId: crypto.randomUUID(),
        rows: [{ ...row, allowDuplicate: true as const }],
      };
      const result = { imported: 1, updated: 0, skipped: 0 };
      expect(
        yield* Effect.all(
          [confirm(budgets, duplicate), confirm(budgets, duplicate)],
          { concurrency: 2 },
        ),
      ).toEqual([result, result]);
      expect(yield* forAccount()).toHaveLength(4);
      expect(
        yield* confirm(budgets, {
          ...duplicate,
          confirmationId: crypto.randomUUID(),
        }),
      ).toEqual(result);
      expect(yield* forAccount()).toHaveLength(5);

      const latest = yield* budgets.preview({ ...input, rows: [row] });
      const [first, ...remaining] = latest.matchGroups[0] ?? [];
      if (!first) throw new Error("Expected saved matches");
      const override = {
        ...input,
        confirmationId: crypto.randomUUID(),
        rows: [
          {
            ...row,
            categories: ["Other"],
            updateMatches: [first, ...remaining] as const,
          },
        ],
      };
      expect(yield* confirm(budgets, override)).toEqual({
        imported: 0,
        updated: 4,
        skipped: 0,
      });
      expect(
        (yield* forAccount())
          .filter(({ description }) => description === row.description)
          .map(({ categories }) => categories),
      ).toEqual([["Other"], ["Other"], ["Other"], ["Other"]]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Budgets.baseLayer.pipe(
          Layer.provideMerge(DatabaseTest),
          Layer.provide(BunServices.layer),
        ),
      ),
    ),
);
