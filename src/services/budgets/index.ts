import { BunServices } from "@effect/platform-bun";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { BudgetAccount, BudgetAccountId, BudgetConfirmation, BudgetImportError, BudgetTransaction, NewBudgetAccount, UpdateBudgetAccountRequest } from "./schema";
import { loadMerchantMatcher, suggestBudgetCategory } from "./categories";

const Empty = Schema.Struct({}).annotate({ identifier: "ListBudgetTransactions" });
const AccountRequest = Schema.Struct({ accountId: BudgetAccountId })
  .annotate({ identifier: "BudgetAccountRequest" });
const Id = Schema.Struct({ id: Schema.String }).annotate({ identifier: "BudgetRecordId" });
const ImportLookup = Schema.Struct({ accountId: BudgetAccountId, hash: BudgetConfirmation.fields.hash })
  .annotate({ identifier: "BudgetImportLookup" });

export const budgetRowKey = (row: { date: string; cents: number; description: string }) =>
  JSON.stringify([row.date, row.cents, row.description.toLowerCase().replace(/\s+/g, " ")]);

export class Budgets extends Context.Service<Budgets>()("Budgets", {
  make: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const suggestCategory = suggestBudgetCategory(yield* loadMerchantMatcher);
    const listAccounts = SqlSchema.findAll({
      Request: Empty,
      Result: BudgetAccount,
      execute: () => sql`SELECT id, name, notes, url, logo_asset_id AS "logoAssetId" FROM budget_accounts ORDER BY lower(name), id`,
    });
    const createAccount = SqlSchema.findOneOption({
      Request: NewBudgetAccount,
      Result: BudgetAccount,
      execute: ({ name, notes, url, logoAssetId }) => sql`
        INSERT INTO budget_accounts (name, notes, url, logo_asset_id) VALUES (${name}, ${notes}, ${url}, ${logoAssetId})
        ON CONFLICT (lower(name)) DO NOTHING
        RETURNING id, name, notes, url, logo_asset_id AS "logoAssetId"
      `,
    });
    const updateAccount = SqlSchema.findOneOption({
      Request: UpdateBudgetAccountRequest,
      Result: BudgetAccount,
      execute: ({ accountId, details: { name, notes, url, logoAssetId } }) => sql`
        UPDATE budget_accounts SET name = ${name}, notes = ${notes}, url = ${url}, logo_asset_id = ${logoAssetId}
        WHERE id = ${accountId}
        RETURNING id, name, notes, url, logo_asset_id AS "logoAssetId"
      `,
    });
    const findAccount = SqlSchema.findOneOption({
      Request: AccountRequest,
      Result: BudgetAccount,
      execute: ({ accountId }) => sql`
        SELECT id, name, notes, url, logo_asset_id AS "logoAssetId" FROM budget_accounts WHERE id = ${accountId}
      `,
    });
    const requireAccount = Effect.fn("Budgets.requireAccount")(function* (accountId: string) {
      const account = yield* findAccount({ accountId });
      if (Option.isNone(account)) return yield* new BudgetImportError({ message: "Choose an existing budget account." });
      return account.value;
    });
    const transactions = sql`
      SELECT t.id, t.posted_date::text AS date, t.description, t.amount_cents AS cents,
        t.type, t.categories, a.name AS account, a.logo_asset_id AS "accountLogoAssetId"
      FROM budget_transactions t
      JOIN budget_imports i ON i.id = t.import_id
      JOIN budget_accounts a ON a.id = i.account_id
    `;
    const list = SqlSchema.findAll({
      Request: Empty,
      Result: BudgetTransaction,
      execute: () => sql`${transactions} ORDER BY t.posted_date DESC, t.id`,
    });
    const listAccount = SqlSchema.findAll({
      Request: AccountRequest,
      Result: BudgetTransaction,
      execute: ({ accountId }) => sql`${transactions} WHERE i.account_id = ${accountId}`,
    });
    const findImport = SqlSchema.findOneOption({
      Request: ImportLookup,
      Result: Id,
      execute: ({ accountId, hash }) => sql`
        SELECT id FROM budget_imports WHERE account_id = ${accountId} AND file_hash = ${hash}
      `,
    });
    const applyImport = Effect.fn("Budgets.applyImport")((input: typeof BudgetConfirmation.Type) =>
      sql.withTransaction(Effect.gen(function* () {
        yield* requireAccount(input.accountId);
        const [batch] = yield* sql<{ id: string }>`
          INSERT INTO budget_imports (account_id, file_hash, source_asset_id)
          VALUES (${input.accountId}, ${input.hash}, ${input.assetId})
          ON CONFLICT (account_id, file_hash) DO NOTHING RETURNING id
        `;
        if (!batch) return { imported: 0, alreadyImported: true };
        const records = input.rows.map((row) => ({
          posted_date: row.date,
          description: row.description,
          amount_cents: row.cents,
          type: row.type,
          categories: [...new Set(row.categories)],
        }));
        yield* sql`
          INSERT INTO budget_transactions (import_id, posted_date, description, amount_cents, type, categories)
          SELECT ${batch.id}::uuid, row.posted_date, row.description, row.amount_cents, row.type, row.categories
          FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb)
            AS row(posted_date date, description text, amount_cents integer, type text, categories text[])
        `;
        return { imported: input.rows.length, alreadyImported: false };
      })),
    );
    const preview = Effect.fn("Budgets.preview")(function* (input: typeof BudgetConfirmation.Type) {
      const account = yield* requireAccount(input.accountId);
      const receipt = yield* findImport(input);
      const alreadyImported = Option.isSome(receipt);
      const keys = alreadyImported ? new Set<string>() : new Set(
        (yield* listAccount({ accountId: input.accountId })).map(budgetRowKey),
      );
      return {
        account: account.name,
        accountId: account.id,
        hash: input.hash,
        alreadyImported,
        rows: input.rows.map((row) => {
          const suggestion = suggestCategory(row);
          return {
            ...row,
            categories: row.categories.length > 0 ? row.categories : suggestion ? [suggestion] : [],
            possibleDuplicate: keys.has(budgetRowKey(row)),
          };
        }),
      };
    });
    return { list, listAccounts, createAccount, updateAccount, preview, applyImport };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make).pipe(Layer.provide(BunServices.layer));
}
