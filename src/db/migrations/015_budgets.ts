import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE budget_accounts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      notes text,
      url text,
      logo_asset_id uuid
    )
  `;
  yield* sql`CREATE UNIQUE INDEX budget_accounts_name ON budget_accounts (lower(name))`;
  yield* sql`
    CREATE TABLE budget_imports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_id uuid NOT NULL REFERENCES budget_accounts(id) ON DELETE CASCADE,
      source_asset_id uuid NOT NULL,
      file_hash text NOT NULL,
      imported_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (account_id, file_hash)
    )
  `;
  yield* sql`
    CREATE TABLE budget_transactions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      import_id uuid NOT NULL REFERENCES budget_imports(id) ON DELETE CASCADE,
      posted_date date NOT NULL,
      description text NOT NULL,
      amount_cents integer NOT NULL CHECK (amount_cents <> 0),
      type text NOT NULL,
      categories text[] NOT NULL
    )
  `;
  yield* sql`CREATE INDEX budget_transactions_date ON budget_transactions (posted_date DESC)`;
  yield* sql`CREATE INDEX budget_transactions_import ON budget_transactions (import_id)`;
});
