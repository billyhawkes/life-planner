import { expect, it } from "bun:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { postgresLayer } from "@/db";
import budgets from "@/db/migrations/015_budgets";

it.skipIf(!process.env.TEST_DATABASE_URL)("creates budget accounts and account-owned transactions on a fresh schema", () =>
  Effect.runPromise(Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const schema = `budgets_test_${crypto.randomUUID().replaceAll("-", "")}`;
    yield* sql.withTransaction(Effect.gen(function* () {
      yield* sql`CREATE SCHEMA ${sql(schema)}`;
      yield* sql`SET LOCAL search_path TO ${sql(schema)}`;
      yield* budgets;

      const accountId = crypto.randomUUID();
      yield* sql`
        INSERT INTO budget_accounts (id, name, notes, url)
        VALUES (${accountId}, 'Checking', 'Test notes', 'https://example.com')
      `;
      yield* sql`
        INSERT INTO budget_transactions (account_id, posted_date, description, amount_cents, type, categories)
        VALUES (${accountId}, '2026-11-09', 'New purchase', -600, 'expense', ARRAY['Groceries'])
      `;
      expect(yield* sql`
        SELECT t.description, t.amount_cents, t.account_id, a.notes, a.url
        FROM budget_transactions t JOIN budget_accounts a ON a.id = t.account_id
      `).toEqual([
        { description: "New purchase", amount_cents: -600, account_id: accountId, notes: "Test notes", url: "https://example.com" },
      ]);
      yield* sql`DELETE FROM budget_accounts WHERE id = ${accountId}`;
      expect(yield* sql`SELECT id FROM budget_transactions`).toEqual([]);
      yield* sql`DROP SCHEMA ${sql(schema)} CASCADE`;
    }));
  }).pipe(Effect.provide(postgresLayer("TEST_DATABASE_URL")))),
);
