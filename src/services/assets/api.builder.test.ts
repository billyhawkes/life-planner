import { expect, it } from "bun:test";
import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { Effect, Layer, Schedule, Schema, Stream } from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter } from "effect/http";
import { AssetUploadOptions, AssetUploadStartSchema } from "@krak-stack/registry/assets/schema";
import { ExpireAssetUploadV1 } from "@krak-stack/registry/assets/workflow";
import { FileStorage } from "@krak-stack/registry/file-storage";
import { SqlClient } from "effect/sql";
import { WorkflowEngine } from "effect/workflow";
import { databaseTest } from "@/db/test";
import { apiRoutes, plannerServices } from "@/http";
import { BudgetAccount, BudgetPreview } from "@/services/budgets/schema";
import { intakeRoutes } from "./api.builder";
import { assetServices, assetSqlNames, backfillUploadExpiry, owner } from "./index";

it("starts one expiry workflow per legacy planner upload across replica starts", async () => {
  const seen: string[] = [];
  const workflows = ExpireAssetUploadV1.toLayer(({ uploadToken }) =>
    Effect.sync(() => { seen.push(uploadToken); }),
  ).pipe(Layer.provideMerge(WorkflowEngine.layerMemory));
  const token = crypto.randomUUID();
  await Effect.runPromise(Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`CREATE TABLE asset_upload_intents (
      organization_id TEXT, actor_id TEXT, upload_token TEXT, expires_at INTEGER
    )`;
    yield* sql`INSERT INTO asset_upload_intents VALUES
      (${owner.organizationId}, ${owner.actorId}, ${token}, unixepoch() + 60),
      ('another', ${owner.actorId}, ${crypto.randomUUID()}, unixepoch() + 60),
      (${owner.organizationId}, ${owner.actorId}, ${crypto.randomUUID()}, unixepoch() + 100000)`;
    yield* backfillUploadExpiry;
    yield* backfillUploadExpiry;
    yield* Effect.yieldNow;
  }).pipe(Effect.provide(Layer.merge(workflows, databaseTest()))));
  expect(seen).toEqual([token]);
});

it("protects original files and replays a confirmed statement after deletion", async () => {
  const origin = "http://localhost";
  const original = crypto.randomUUID();
  const objects = new Map<string, Uint8Array>([[`assets/${original}`, new TextEncoder().encode("old")]]);
  const storage = Layer.succeed(FileStorage, {
    get: (key) => Effect.sync(() => {
      const data = objects.get(key);
      return data ? Stream.make(data) : null;
    }),
    write: (key, data) => Effect.sync(() => { objects.set(key, data); }),
    remove: (key) => Effect.sync(() => { objects.delete(key); }),
    exists: (key) => Effect.sync(() => objects.has(key)),
    size: (key) => Effect.sync(() => objects.get(key)?.length),
    start: () => Effect.die("Unexpected multipart upload"),
    part: () => Effect.die("Unexpected part"),
    abort: () => Effect.die("Unexpected abort"),
  });
  const db = databaseTest(assetSqlNames);
  const files = assetServices.pipe(
    Layer.provideMerge(WorkflowEngine.layerMemory),
    Layer.provide(Layer.effectDiscard(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT INTO legacy_assets VALUES (${original}, 'old.txt', 'text/plain', 3,
        ${"a".repeat(64)}, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 1)`;
    }))),
    Layer.provide(Layer.merge(db, storage)),
  );
  const services = plannerServices.pipe(Layer.provideMerge(db), Layer.provide(BunServices.layer));
  const web = HttpRouter.toWebHandler(Layer.merge(apiRoutes, intakeRoutes(origin)).pipe(
    HttpRouter.provideRequest(Layer.merge(services, files)),
    Layer.provideMerge(BunHttpServer.layerHttpServices),
  ), { disableLogger: true });
  const request = (path: string, init?: RequestInit) => web.handler(new Request(origin + path, init));
  const json = (path: string, body: object, method = "POST") =>
    request(path, { method, headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  const csv = "date,description,amount\n2026-12-01,Coffee,-2.50\n";
  const bytes = new TextEncoder().encode(csv);
  const checksum = await Effect.runPromise(Digest.Digest.use((digest) =>
    digest.digestHex(Digest.sha256, bytes)).pipe(Effect.provide(Digest.layerWebCrypto)));
  const metadata = { name: "statement.csv", mimeType: "text/csv", byteSize: bytes.length, checksum };
  try {
    const path = "/api/assets";
    const options = Schema.decodeUnknownSync(AssetUploadOptions)(await (await request(`${path}/upload/options`)).json());
    expect(options).toEqual({ maxUploadBytes: 5_000_000_000, partSize: 8 * 1024 * 1024, zipModes: ["preserve"] });
    expect(await (await request(`${path}/${original}/file`)).text()).toBe("old");
    expect((await json(path, { ids: [original] }, "DELETE")).status).toBe(200);
    expect((await json(path, { ...metadata, byteSize: options.maxUploadBytes + 1 })).status).toBe(400);
    expect((await json(path, { ...metadata, partChecksums: [checksum] })).status).toBe(400);
    expect((await request(path, { method: "POST" })).status).toBe(403);
    expect((await request(path, { method: "POST", headers: { origin }, body: "{" })).status).toBe(400);
    expect((await request(`${path}?kind=invalid`)).status).toBe(400);
    expect((await json(path, { ...metadata, mimeType: "text/html" })).status).toBe(400);
    const upload = Schema.decodeUnknownSync(AssetUploadStartSchema)(await (await json(path, metadata)).json());
    const { assetId, uploadUrl } = upload;
    const file = `${path}/${assetId}/file`;
    const put = (body: string) => request(uploadUrl, {
      method: "PUT", headers: { origin, "content-type": metadata.mimeType, "content-length": String(bytes.length) }, body,
    });
    expect((await put(csv.replace("2.50", "9.99"))).status).toBe(400);
    expect(objects.size).toBe(0);
    expect((await request(file)).status).toBe(404);
    expect((await put(csv)).status).toBe(204);
    const completion = await request(`${path}/${assetId}/complete`, { method: "POST", headers: { origin } });
    expect(await completion.text()).toContain('"uploadStatus":"published"');
    expect((await put(csv)).status).toBe(404);
    expect((await json(path, { ...metadata, assetId })).status).toBe(403);
    expect((await json(`${path}/${assetId}`, { name: "Statement" }, "PATCH")).status).toBe(204);
    const response = await request(file);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(await response.text()).toBe(csv);
    const account = Schema.decodeUnknownSync(BudgetAccount)(await (await json("/api/budgets/accounts", {
      name: "Test", notes: null, url: null, logoAssetId: assetId,
    })).json());
    expect(await (await json(path, { ids: [assetId] }, "DELETE")).json()).toEqual({
      deletedIds: [], failures: [{ id: assetId, reason: "in_use" }],
    });
    expect((await json(`/api/budgets/accounts/${account.id}`, {
      name: "Test", notes: null, url: null, logoAssetId: null,
    }, "PUT")).status).toBe(200);
    const preview = Schema.decodeUnknownSync(BudgetPreview)(await (await json("/api/budgets/import/preview", {
      accountId: account.id, assetId,
    })).json());
    expect(preview.rows[0]).toMatchObject({ description: "Coffee", cents: -250 });
    const confirm = (category: string) => json("/api/budgets/import", {
      ...preview, rows: [{ ...preview.rows[0], sourceIndex: 0, categories: [category] }],
    });
    const receipt = { imported: 1, updated: 0, skipped: 0 };
    expect(await (await confirm("Groceries")).json()).toEqual(receipt);
    expect((await json(path, { ids: [assetId] }, "DELETE")).status).toBe(200);
    // The detached cleanup workflow can finish after the HTTP response.
    expect(await Effect.runPromise(Effect.sync(() => objects.size).pipe(
      Effect.repeat({ schedule: Schedule.spaced("20 millis"), until: (size) => size === 0 }),
      Effect.timeout("3 seconds"),
    ))).toBe(0);
    expect((await request(file)).status).toBe(404);
    expect(await (await confirm("Groceries")).json()).toEqual(receipt);
    expect((await confirm("Dining")).status).toBe(400);
  } finally {
    await web.dispose();
  }
});
