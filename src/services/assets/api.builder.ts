import { AssetIdsPayloadSchema, AssetListQuerySchema, AssetRenamePayloadSchema, AssetUploadPayloadSchema, AssetUploadSizeSchema } from "@krak-stack/registry/assets/schema";
import { DateTime, Effect, Layer, Schema } from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse as Response } from "effect/http";
import { SqlClient } from "effect/sql";
import { budgetIntakeRoutes } from "@/services/budgets/api.builder";
import { AssetStore, getAsset, type Asset } from "./index";

const upload = Schema.Struct({
  ...AssetUploadPayloadSchema.fields,
  ...AssetRenamePayloadSchema.fields,
  checksum: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  byteSize: AssetUploadSizeSchema,
  // Match the file types accepted by the Assets client at the API boundary.
  mimeType: Schema.Literals([
    "image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml",
    "video/mp4", "video/webm", "text/csv", "text/markdown", "text/plain", "text/rtf", "text/vtt",
    "application/json", "application/pdf", "application/rtf", "application/zip",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ]),
}).annotate({ identifier: "PlannerAssetUpload" });
const empty = (status: number) => Response.empty({ status });
const assetRequest = Effect.gen(function* () {
  const req = yield* HttpServerRequest.HttpServerRequest;
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const [, id, action] = /^\/api\/assets\/([a-f0-9-]+)(?:\/(file|upload|complete))?$/.exec(pathname) ?? [];
  const sql = yield* SqlClient.SqlClient;
  const store = yield* AssetStore;
  const now = DateTime.formatIso(yield* DateTime.now);
  if (pathname === "/api/assets") {
    if (req.method === "GET") {
      const query = yield* Schema.decodeEffect(AssetListQuerySchema)(Object.fromEntries(searchParams));
      const rows = yield* sql<Pick<Asset, "id" | "name" | "mimeType" | "byteSize" | "createdAt" | "updatedAt">>`
        SELECT id, name, mime_type AS mimeType, byte_size AS byteSize, created_at AS createdAt, updated_at AS updatedAt
        FROM assets WHERE published ORDER BY created_at DESC`;
      const search = query.search?.toLowerCase() ?? "";
      const kind = query.kind;
      const items = rows.filter((row) => {
        const category = row.mimeType.startsWith("image/") ? "image" : row.mimeType.startsWith("video/") ? "video"
          : row.mimeType === "text/vtt" ? "caption" : "document";
        return (!kind || category === kind) && row.name.toLowerCase().includes(search);
      }).map((row) => ({ ...row, url: `/api/assets/${row.id}/file` }));
      return Response.jsonUnsafe({ items, stats: { assetCount: rows.length,
        storageUsedBytes: rows.reduce((sum, row) => sum + row.byteSize, 0) } });
    }
    if (req.method === "POST") {
      const input = yield* Schema.decodeUnknownEffect(upload)(yield* req.json);
      if (input.assetId) return empty(403);
      const assetId = crypto.randomUUID();
      yield* sql`INSERT INTO assets(id,name,mime_type,byte_size,checksum,created_at,updated_at)
        VALUES (${assetId},${input.name},${input.mimeType},${input.byteSize},${input.checksum},${now},${now})`;
      return Response.jsonUnsafe({ assetId, uploadUrl: `/api/assets/${assetId}/upload`, contentType: input.mimeType });
    }
    if (req.method === "DELETE") {
      const { ids } = yield* Schema.decodeUnknownEffect(AssetIdsPayloadSchema)(yield* req.json);
      const deletedIds = [];
      const failures = [];
      for (const key of ids) {
        const [deleted] = yield* sql`DELETE FROM assets WHERE id = ${key}
          AND NOT EXISTS (SELECT 1 FROM budget_accounts WHERE logo_asset_id = ${key}) RETURNING id`;
        if (!deleted) failures.push({ id: key, reason: (yield* getAsset(key)) ? "in_use" : "not_found" });
        else {
          yield* store.remove(key);
          deletedIds.push(key);
        }
      }
      return Response.jsonUnsafe({ deletedIds, failures });
    }
    return empty(405);
  }
  if (!id) return empty(404);
  const asset = yield* getAsset(id, true);
  if (!asset) return empty(404);
  if (action === "upload" && req.method === "PUT") {
    if (asset.published) return empty(403);
    if (Number(req.headers["content-length"]) !== asset.byteSize) return empty(400);
    const bytes = yield* req.arrayBuffer;
    const hash = yield* Digest.Digest.use((d) => d.digestHex(Digest.sha256, new Uint8Array(bytes)))
      .pipe(Effect.provide(Digest.layerWebCrypto));
    if (hash !== asset.checksum || bytes.byteLength !== asset.byteSize) return empty(400);
    yield* store.put(id, bytes);
    yield* sql`UPDATE assets SET published = 1 WHERE id = ${id}`;
    return empty(204);
  }
  const state = { assetId: id, uploadStatus: asset.published ? "published" : "pending" };
  if (!action && req.method === "GET") return Response.jsonUnsafe(state);
  if (!asset.published) return empty(404);
  if (action === "complete" && req.method === "POST")
    return Response.text(`event: message\ndata: ${JSON.stringify(state)}\n\n`, { contentType: "text/event-stream" });
  if (!action && req.method === "PATCH") {
    const { name } = yield* Schema.decodeUnknownEffect(AssetRenamePayloadSchema)(yield* req.json);
    yield* sql`UPDATE assets SET name = ${name}, updated_at = ${now} WHERE id = ${id}`;
    return empty(204);
  }
  if (action === "file" && req.method === "GET") {
    const body = yield* store.get(id);
    if (!body) return empty(404);
    const inline = /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm)|application\/pdf)$/.test(asset.mimeType)
      && !searchParams.has("download");
    return Response.stream(body, { contentType: asset.mimeType, contentLength: asset.byteSize, headers: {
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    } });
  }
  return empty(405);
}).pipe(Effect.catch((error) => Effect.succeed(empty(
  Schema.isSchemaError(error) || error._tag === "HttpServerError" ? 400 : 500,
))));

export const intakeRoutes = (origin: string) => Layer.mergeAll(
  HttpRouter.add("*", "/api/assets", assetRequest),
  HttpRouter.add("*", "/api/assets/*", assetRequest),
  budgetIntakeRoutes,
).pipe(Layer.provide(HttpRouter.middleware()((next) => Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (request.method !== "GET" && request.method !== "HEAD" && request.headers.origin !== origin)
    return empty(403);
  return Response.setHeaders(yield* next, {
    "cache-control": "private, no-store, no-transform", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
  });
})).layer));
