import { Assets } from "@krak-stack/registry/assets";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Effect, Layer, String } from "effect";
import { SqlClient } from "effect/sql";
import { WorkflowEngine } from "effect/workflow";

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

export const assetServices = assetUploadScanWorkflowLayer.pipe(
  Layer.provideMerge(WorkflowEngine.layerMemory),
  Layer.provideMerge(Assets.layer({
    sqliteTransactions: "atomic-batch",
    maxUploadBytes: 5_000_000_000,
    partSize: 8 * 1024 * 1024,
    zipModes: ["preserve"],
  }).pipe(Layer.tap(() => adoptOriginals))),
);
