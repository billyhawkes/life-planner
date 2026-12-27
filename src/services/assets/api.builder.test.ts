import { expect, it } from "bun:test";
import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { Effect, Layer, Schema, Stream } from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter } from "effect/http";
import { AssetUploadStartSchema } from "@krak-stack/registry/assets/schema";
import { DatabaseTest } from "@/db/test";
import { apiRoutes, plannerServices } from "@/http";
import { BudgetAccount, BudgetPreview } from "@/services/budgets/schema";
import { intakeRoutes } from "./api.builder";
import { AssetStore } from "./index";

it("protects original files and replays a confirmed statement after deletion", async () => {
  const origin = "http://localhost";
  const objects = new Map<string, ArrayBuffer>();
  const files = Layer.succeed(AssetStore, {
    get: (id) => Effect.sync(() => {
      const data = objects.get(id);
      return data ? Stream.make(new Uint8Array(data)) : null;
    }),
    put: (id, data) => Effect.sync(() => { objects.set(id, data); }),
    remove: (id) => Effect.sync(() => { objects.delete(id); }),
  });
  const services = plannerServices.pipe(Layer.provideMerge(DatabaseTest), Layer.provide(BunServices.layer));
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
    expect((await request(path, { method: "POST" })).status).toBe(403);
    expect((await request(path, { method: "POST", headers: { origin }, body: "{" })).status).toBe(400);
    expect((await request(`${path}?kind=invalid`)).status).toBe(400);
    expect((await json(path, { ...metadata, mimeType: "text/html" })).status).toBe(400);
    const upload = Schema.decodeUnknownSync(AssetUploadStartSchema)(await (await json(path, metadata)).json());
    const { assetId, uploadUrl } = upload;
    const file = `${path}/${assetId}/file`;
    const put = (body: string) => request(uploadUrl, {
      method: "PUT", headers: { origin, "content-length": String(bytes.length) }, body,
    });
    expect((await put(csv.replace("2.50", "9.99"))).status).toBe(400);
    expect(objects.size).toBe(0);
    expect((await request(file)).status).toBe(404);
    expect((await put(csv)).status).toBe(204);
    expect((await put(csv)).status).toBe(403);
    expect((await json(path, { ...metadata, assetId })).status).toBe(403);
    expect((await json(`${path}/${assetId}`, { name: "Statement" }, "PATCH")).status).toBe(204);
    const response = await request(file);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(await response.text()).toBe(csv);
    const account = Schema.decodeUnknownSync(BudgetAccount)(await (await json("/api/budgets/accounts", {
      name: "Test", notes: null, url: null, logoAssetId: null,
    })).json());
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
    expect(objects.size).toBe(0);
    expect((await request(file)).status).toBe(404);
    expect(await (await confirm("Groceries")).json()).toEqual(receipt);
    expect((await confirm("Dining")).status).toBe(400);
  } finally {
    await web.dispose();
  }
});
