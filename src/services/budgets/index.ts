import { BunServices } from "@effect/platform-bun";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { BudgetAccount, BudgetAccountId, type BudgetConfirmation, BudgetImportError, type BudgetMatch, type BudgetPreview, BudgetRow, BudgetTransaction, NewBudgetAccount, UpdateBudgetAccountRequest } from "./schema";
import { loadMerchantMatcher, suggestBudgetDefaults } from "./categories";

const Empty = Schema.Struct({}).annotate({ identifier: "ListBudgetTransactions" });
const AccountRequest = Schema.Struct({ accountId: BudgetAccountId })
  .annotate({ identifier: "BudgetAccountRequest" });
export const budgetRowKey = (row: { date: string; cents: number; description: string }) =>
  JSON.stringify([row.date, row.cents, row.description.toLowerCase().replace(/\s+/g, " ")]);

const rowOccurrences = (rows: readonly (typeof BudgetRow.Type)[]) => {
  const counts = new Map<string, number>();
  return rows.map((row) => {
    const key = budgetRowKey(row);
    const position = (counts.get(key) ?? 0) + 1;
    counts.set(key, position);
    return position;
  });
};

const matchesByKey = (rows: readonly BudgetTransaction[]) => {
  const matches = new Map<string, BudgetTransaction[]>();
  for (const row of rows) {
    const key = budgetRowKey(row);
    const bucket = matches.get(key);
    if (bucket) bucket.push(row);
    else matches.set(key, [row]);
  }
  return matches;
};

export class Budgets extends Context.Service<Budgets>()("Budgets", {
  make: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const suggestDefaults = suggestBudgetDefaults(yield* loadMerchantMatcher);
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
      JOIN budget_accounts a ON a.id = t.account_id
    `;
    const list = SqlSchema.findAll({
      Request: Empty,
      Result: BudgetTransaction,
      execute: () => sql`${transactions} ORDER BY t.posted_date DESC, t.id`,
    });
    const listAccount = SqlSchema.findAll({
      Request: AccountRequest,
      Result: BudgetTransaction,
      execute: ({ accountId }) => sql`${transactions} WHERE t.account_id = ${accountId} ORDER BY t.id`,
    });
    const applyImport = Effect.fn("Budgets.applyImport")((
      input: typeof BudgetConfirmation.Type,
      sourceRows: readonly (typeof BudgetRow.Type)[],
    ) =>
      sql.withTransaction(Effect.gen(function* () {
        // Confirmations for one account must check for matches after earlier writes commit.
        const [account] = yield* sql`SELECT id FROM budget_accounts WHERE id = ${input.accountId} FOR UPDATE`;
        if (!account) return yield* new BudgetImportError({ message: "Choose an existing budget account." });
        const { accountId, confirmationId, rows } = input;
        const saved = yield* listAccount({ accountId });
        const matches = matchesByKey(saved);
        const savedIds = new Set(saved.map(({ id }) => id));
        // The workflow can replay after the SQL commit but before recording the
        // activity result. Stable IDs protect even forced duplicate inserts.
        const insertIds = new Map((yield* sql<{ sourceIndex: number; id: string }>`
          SELECT source_index AS "sourceIndex",
            (substr(hash, 1, 12) || '8' || substr(hash, 14, 3) || '8' || substr(hash, 18, 15))::uuid AS id
          FROM unnest(${rows.filter((row) => !row.updateMatch && !row.updateMatches).map(({ sourceIndex }) => sourceIndex)}::int[])
            AS source(source_index)
          CROSS JOIN LATERAL (SELECT encode(sha256(convert_to(
            ${`${accountId}:${confirmationId}:`} || source_index::text, 'UTF8'
          )), 'hex') AS hash) AS digest
        `).map(({ sourceIndex, id }) => [sourceIndex, id] as const));
        const occurrences = rowOccurrences(sourceRows);
        const updates = new Map<string, { id: string; type: typeof BudgetRow.Type.type; categories: string[] }>();
        const inserts = [];
        let skipped = 0;
        let alreadyInserted = 0;
        for (const row of input.rows) {
          const candidates = matches.get(budgetRowKey(row)) ?? [];
          const categories = [...new Set(row.categories)];
           if (row.updateMatches !== undefined || row.updateMatch !== undefined) {
             if (row.updateMatches !== undefined && row.updateMatch !== undefined)
               return yield* new BudgetImportError({ message: "Specify either one saved match or a list of saved matches." });
             const byId = new Map(candidates.map((match) => [match.id, match]));
             for (const expected of row.updateMatches ?? (row.updateMatch ? [row.updateMatch] : [])) {
               const match = byId.get(expected.id);
               if (!match || updates.has(expected.id))
                 return yield* new BudgetImportError({ message: "Each update must match a different saved transaction in this account. Preview the statement again." });
               const savedCategories = new Set(match.categories);
               const expectedCategories = new Set(expected.categories);
               if (match.type !== expected.type || savedCategories.size !== expectedCategories.size ||
                 [...savedCategories].some((category) => !expectedCategories.has(category)))
                 return yield* new BudgetImportError({ message: "A saved transaction changed after preview. Preview the statement again before updating it." });
               updates.set(expected.id, { id: expected.id, type: row.type, categories });
             }
           } else {
             const id = insertIds.get(row.sourceIndex);
             if (!id) return yield* new BudgetImportError({ message: "Selected transactions no longer match the asset. Preview it again." });
             if (savedIds.has(id)) alreadyInserted++;
             else if (candidates.length >= occurrences[row.sourceIndex] && !row.allowDuplicate) skipped++;
             else inserts.push({
               id, posted_date: row.date, description: row.description, amount_cents: row.cents, type: row.type, categories,
             });
          }
        }
        if (updates.size > 0) yield* sql`
          UPDATE budget_transactions t SET type = row.type, categories = row.categories
          FROM jsonb_to_recordset(${JSON.stringify([...updates.values()])}::jsonb)
            AS row(id uuid, type text, categories text[])
          WHERE t.account_id = ${input.accountId} AND t.id = row.id
        `;
        if (inserts.length > 0) yield* sql`
          INSERT INTO budget_transactions (id, account_id, posted_date, description, amount_cents, type, categories)
          SELECT row.id, ${accountId}::uuid, row.posted_date, row.description, row.amount_cents, row.type, row.categories
          FROM jsonb_to_recordset(${JSON.stringify(inserts)}::jsonb)
            AS row(id uuid, posted_date date, description text, amount_cents integer, type text, categories text[])
        `;
        return { imported: inserts.length + alreadyInserted, updated: updates.size, skipped };
      })),
    );
    const preview = Effect.fn("Budgets.preview")(function* (input: Pick<BudgetPreview, "accountId" | "hash"> & {
      rows: readonly typeof BudgetRow.Type[];
    }) {
      const account = yield* requireAccount(input.accountId);
      const matches = matchesByKey(yield* listAccount({ accountId: input.accountId }));
      const matchGroups: (typeof BudgetMatch.Type)[][] = [];
      const groupByKey = new Map<string, number>();
      const occurrences = rowOccurrences(input.rows);
      const rows = input.rows.map((row, index) => {
        const key = budgetRowKey(row);
        const candidates = matches.get(key);
        if (!candidates || candidates.length < occurrences[index])
          return { ...suggestDefaults(row), matchGroup: null };
        let matchGroup = groupByKey.get(key);
        if (matchGroup === undefined) {
          matchGroup = matchGroups.length;
          groupByKey.set(key, matchGroup);
          matchGroups.push(candidates.map(({ id, date, description, cents, type, categories }) => ({
            id, date, description, cents, type, categories,
          })));
        }
        return { ...suggestDefaults(row), matchGroup };
      });
      return {
        account: account.name,
        accountId: account.id,
        hash: input.hash,
        matchGroups,
        rows,
      };
    });
    return { list, listAccounts, createAccount, updateAccount, preview, applyImport };
  }),
}) {
  static readonly baseLayer = Layer.effect(this, this.make).pipe(Layer.provide(BunServices.layer));
}
