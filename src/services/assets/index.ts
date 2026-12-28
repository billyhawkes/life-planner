import { Assets } from "@krak-stack/registry/assets";
import { AssetUploadScanKey } from "@krak-stack/registry/assets/schema";
import { ExpireAssetUploadV1 } from "@krak-stack/registry/assets/workflow";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Effect, Layer, Schema, String } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export const owner = { organizationId: "planner", actorId: "owner" };
export const assetSqlNames = {
  transformQueryNames: String.camelToSnake,
  transformResultNames: String.snakeToCamel,
};

// Run after the registry creates its tables. Keep original IDs and R2 keys.
const adoptOriginals = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql.batch([
    sql`INSERT INTO assets (id, organization_id, created_by, object_key, name, mime_type,
          byte_size, checksum, created_at, updated_at)
        SELECT id, ${owner.organizationId}, ${owner.actorId}, 'assets/' || id, name, mime_type,
          byte_size, checksum, created_at, updated_at FROM legacy_assets WHERE published = 1`,
    sql`DELETE FROM legacy_assets WHERE published = 1`,
    // Report the same in_use result as a SQLite foreign key for existing logo references.
    sql`CREATE TRIGGER IF NOT EXISTS protect_account_logo BEFORE DELETE ON assets
        WHEN EXISTS (SELECT 1 FROM budget_accounts WHERE logo_asset_id = OLD.id)
        BEGIN SELECT RAISE(ABORT, 'FOREIGN KEY constraint failed'); END`,
  ]);
});

export const uploadOptions = {
  maxUploadBytes: 5_000_000_000,
  partSize: 8 * 1024 * 1024,
  zipModes: ["preserve"],
} as const;

export const assetServices = assetUploadScanWorkflowLayer.pipe(
  Layer.provideMerge(Assets.layer({
    sqliteTransactions: "atomic-batch",
    ...uploadOptions,
  }).pipe(Layer.tap(() => adoptOriginals))),
);

// Pre-0.11.44 intents have no clock. Starting an existing execution is idempotent,
// including when two replicas pick up the same intent during the rollout.
export const backfillUploadExpiry = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const pending = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: AssetUploadScanKey,
    execute: () => sql`SELECT organization_id AS organizationId, actor_id AS createdBy, upload_token AS uploadToken
      FROM asset_upload_intents WHERE organization_id = ${owner.organizationId}
      AND expires_at <= (SELECT deadline FROM upload_expiry_backfill)`,
  })();
  yield* Effect.forEach(pending, (key) => ExpireAssetUploadV1.execute(key, {
    discard: true, detached: true,
  }), { concurrency: 4, discard: true });
});
