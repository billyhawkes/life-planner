import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { AssetUploadStartSchema } from "@krak-stack/registry/assets/schema";
import { describe, expect, it } from "bun:test";
import { ConfigProvider, Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { DatabaseTest } from "@/db";
import { Budgets } from "@/services/budgets";
import { BudgetPreview } from "@/services/budgets/schema";
import { intakeRoutes } from "./api.builder";

const siteUrl = "http://localhost";
const page = HttpServerResponse.html("<h1>Document intake</h1>");
const disabledBudgetCall = () => Effect.die("Budget intake should be disabled");
const disabledBudgets = Layer.succeed(Budgets, {
  list: disabledBudgetCall,
  listAccounts: disabledBudgetCall,
  createAccount: disabledBudgetCall,
  updateAccount: disabledBudgetCall,
  preview: disabledBudgetCall,
  applyImport: disabledBudgetCall,
});

const serve = (
  enabled: boolean,
  endpoint = "http://127.0.0.1:1",
  runnerPort?: number,
) =>
  HttpRouter.toWebHandler(
    intakeRoutes(page, "TEST_DATABASE_URL").pipe(
      HttpRouter.provideRequest(
        enabled ? Budgets.baseLayer.pipe(Layer.provide(DatabaseTest)) : disabledBudgets,
      ),
      Layer.provide(BunHttpServer.layerHttpServices),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromUnknown({
            ASSETS_ENABLED: enabled,
            SITE_URL: siteUrl,
            TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
            S3_BUCKET: "local-test",
            AWS_ACCESS_KEY_ID: "test-only",
            AWS_SECRET_ACCESS_KEY: "test-only",
            AWS_REGION: "auto",
            AWS_ENDPOINT_URL: endpoint,
            ...(runnerPort === undefined
              ? {}
              : {
                  WORKFLOW_RUNNER_HOST: "127.0.0.1",
                  WORKFLOW_RUNNER_PORT: runnerPort,
                }),
          }),
        ),
      ),
    ),
    { disableLogger: true },
  );

const listen = async (
  response: Effect.Effect<HttpServerResponse.HttpServerResponse, unknown, HttpServerRequest.HttpServerRequest>,
) => {
  const runtime = ManagedRuntime.make(
    HttpServer.serve(response).pipe(
      Layer.provideMerge(BunHttpServer.layerServer({ hostname: "127.0.0.1", port: 0 })),
    ),
  );
  try {
    const address = await runtime.runPromise(
      HttpServer.HttpServer.use((server) => Effect.succeed(HttpServer.formatAddress(server.address))),
    );
    return { url: new URL(address), [Symbol.asyncDispose]: runtime.dispose };
  } catch (cause) {
    await runtime.dispose();
    throw cause;
  }
};

const reservePort = BunHttpServer.make({ hostname: "127.0.0.1", port: 0 }).pipe(
  Effect.map((server) => Number(new URL(HttpServer.formatAddress(server.address)).port)),
);

describe("Document intake", () => {
  it("leaves the assets API unmounted when disabled", async () => {
    const web = serve(false);
    try {
      expect((await web.handler(new Request(`${siteUrl}/assets`))).status).toBe(503);
      expect((await web.handler(new Request(`${siteUrl}/api/assets`))).status).toBe(404);
      expect((await web.handler(new Request(`${siteUrl}/api/budgets/import/preview`, { method: "POST" }))).status).toBe(404);
    } finally {
      await web.dispose();
    }
  });

  it.skipIf(!process.env.TEST_DATABASE_URL)(
    "accepts requests from the private origin without Basic Auth and publishes once across two runners",
    async () => {
      // Real HTTP, Distilled Cloud S3, and Postgres workflows. This stand-in
      // stores bytes locally; it does not validate AWS signatures or CORS.
      const objects = new Map<string, Uint8Array>();
      let publications = 0;
      let blockDownloads = false;
      await using storage = await listen(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const path = new URL(request.url, siteUrl).pathname;
          if (request.method === "PUT") {
            objects.set(path, new Uint8Array(yield* request.arrayBuffer));
            if (!path.includes("/scan-staging/")) publications++;
            return HttpServerResponse.empty({ status: 200, headers: { etag: '"fixture"' } });
          }
          if (request.method === "DELETE") {
            objects.delete(path);
            return HttpServerResponse.empty();
          }
          if (request.method === "GET" && blockDownloads)
            return HttpServerResponse.empty({ status: 404 });
          const bytes = objects.get(path);
          if (!bytes) return HttpServerResponse.empty({ status: 404 });
          const headers = { "content-length": String(bytes.byteLength) };
          return request.method === "HEAD"
            ? HttpServerResponse.empty({ status: 200, headers })
            : HttpServerResponse.uint8Array(bytes, { headers });
        }),
      );
      const [firstPort, secondPort] = await Effect.runPromise(
        Effect.all([reservePort, reservePort]).pipe(Effect.scoped),
      );
      const web = serve(true, storage.url.origin, firstPort);
      const peer = serve(true, storage.url.origin, secondPort);
      const request = (path: string, init?: RequestInit) =>
        web.handler(new Request(`${siteUrl}${path}`, init));
      const name = `synthetic-${crypto.randomUUID()}.csv`;
      const original = new TextEncoder().encode('date,description,amount,type\n2026-12-01,"Coffee, beans",-12.34,expense\n');
      const checksum = await Effect.runPromise(
        Digest.Digest.use((digest) => digest.digestHex(Digest.sha256, original)).pipe(
          Effect.provide(Digest.layerWebCrypto),
        ),
      );
      const account = `budget-test-${crypto.randomUUID()}`;
      const writeHeaders = { origin: siteUrl, "content-type": "application/json" };
      let assetId: string | undefined;
      try {
        for (const path of ["/assets", "/api/assets"]) {
          const response = await request(path);
          expect(response.status).toBe(200);
          expect(response.headers.get("www-authenticate")).toBeNull();
          expect(response.headers.get("cache-control")).toContain("no-store");
        }
        const catalog = await request("/api/assets?search=nonexistent-fixture");
        expect(catalog.status).toBe(200);
        expect(catalog.headers.get("cache-control")).toContain("no-store");
        expect(await catalog.json()).toMatchObject({ items: [] });
        for (const headers of [new Headers(), new Headers({ origin: "https://another.test" })]) {
          expect((await request("/api/assets", { method: "POST", headers })).status).toBe(403);
        }
        const upload = await request("/api/assets", {
          method: "POST",
          headers: writeHeaders,
          body: JSON.stringify({
            name,
            mimeType: "text/csv",
            byteSize: original.length,
            checksum,
          }),
        });
        expect(upload.status).toBe(200);
        const started = Schema.decodeUnknownSync(AssetUploadStartSchema)(await upload.json());
        assetId = started.assetId;
        const uploadUrl = new URL(started.uploadUrl);
        expect(uploadUrl.origin).toBe(storage.url.origin);
        expect(uploadUrl.searchParams.get("X-Amz-Credential")).toContain("/auto/s3/aws4_request");
        const put = await fetch(started.uploadUrl, {
          method: "PUT",
          headers: { "content-type": started.contentType },
          body: original,
        });
        expect(put.ok).toBe(true);
        const complete = () =>
          new Request(`${siteUrl}/api/assets/${assetId}/complete`, {
            method: "POST",
            headers: { origin: siteUrl },
          });
        const peerPage = await peer.handler(
          new Request(`${siteUrl}/assets`),
        );
        expect(peerPage.status).toBe(200);
        // Inter-runner RPC must not inherit the browser's Origin requirement.
        const runnerResponse = await fetch(
          `http://127.0.0.1:${secondPort}/`,
          { method: "POST", body: "" },
        );
        expect(runnerResponse.status).toBe(200);
        await runnerResponse.body?.cancel();
        const receipts = await Promise.all([
          web.handler(complete()),
          peer.handler(complete()),
        ]);
        for (const receipt of receipts)
          expect(await receipt.text()).toContain('"uploadStatus":"published"');
        expect(publications).toBe(1);
        const listed = await request(`/api/assets?${new URLSearchParams({ search: name })}`);
        expect(await listed.json()).toMatchObject({ items: [{ id: assetId, name }] });
        const renamed = `renamed-${name}`;
        const rename = { method: "PATCH", body: JSON.stringify({ name: renamed }) };
        expect((await request(`/api/assets/${assetId}`, rename)).status).toBe(403);
        expect((await request(`/api/assets/${assetId}`, { ...rename, headers: writeHeaders })).status).toBe(204);
        const renamedList = await request(`/api/assets?${new URLSearchParams({ search: renamed })}`);
        expect(await renamedList.json()).toMatchObject({
          items: [{ id: assetId, name: renamed, url: `/api/assets/${assetId}/file` }],
        });
        const replacement = await request("/api/assets", {
          method: "POST",
          headers: writeHeaders,
          body: JSON.stringify({
            assetId, name, mimeType: "text/csv", byteSize: original.length,
            checksum,
          }),
        });
        expect(replacement.status).toBe(403);
        // The publication receipt can be visible before staging cleanup finishes.
        const publishedKeys = () => [...objects.keys()].filter((key) => !key.includes("/scan-staging/"));
        expect(publishedKeys()).toHaveLength(1);
        const redirect = await request(`/api/assets/${assetId}/file`);
        expect(redirect.status).toBe(302);
        const signedDownload = new URL(redirect.headers.get("location") ?? "");
        expect(signedDownload.origin).toBe(storage.url.origin);
        expect(signedDownload.searchParams.get("X-Amz-Credential")).toContain("/auto/s3/aws4_request");
        const file = await request(`/api/assets/${assetId}/file?download=1`);
        expect(file.status).toBe(200);
        expect(file.headers.get("content-disposition")).toContain("attachment");
        expect(new Uint8Array(await file.arrayBuffer())).toEqual(original);
        const previewPath = "/api/budgets/import/preview";
        const createdAccount = await Effect.runPromise(
          Budgets.use((budgets) => budgets.createAccount({ name: account, notes: null, url: null, logoAssetId: null })).pipe(
            Effect.provide(Budgets.baseLayer.pipe(Layer.provide(DatabaseTest))),
            Effect.provide(BunServices.layer),
          ),
        );
        if (Option.isNone(createdAccount)) throw new Error("Expected account to be created");
        const previewPayload = JSON.stringify({ accountId: createdAccount.value.id, assetId });
        expect((await request(previewPath, { method: "POST", body: previewPayload })).status).toBe(403);
        const response = await request(previewPath, {
          method: "POST", headers: writeHeaders, body: previewPayload,
        });
        expect(response.status).toBe(200);
        const preview = Schema.decodeUnknownSync(BudgetPreview)(await response.json());
        expect(preview.rows).toEqual([{
          date: "2026-12-01", description: "Coffee, beans", cents: -1234,
          type: "expense", categories: [], matchGroup: null,
        }]);
        const renamedWithoutExtension = await request(`/api/assets/${assetId}`, {
          method: "PATCH", headers: writeHeaders, body: JSON.stringify({ name: "December statement" }),
        });
        expect(renamedWithoutExtension.status).toBe(204);
        const confirm = (categories = ["Groceries"]) => new Request(`${siteUrl}/api/budgets/import`, {
          method: "POST", headers: writeHeaders, body: JSON.stringify({
            ...preview,
            rows: [{ date: "2026-12-01", description: "Coffee, beans", cents: -1234, type: "expense", categories, sourceIndex: 0 }],
          }),
        });
        const results = await Promise.all([web.handler(confirm()), peer.handler(confirm())]);
        expect(results.map(({ status }) => status)).toEqual([200, 200]);
        const receipt = { imported: 1, updated: 0, skipped: 0 };
        expect(await Promise.all(results.map((response) => response.json()))).toEqual([receipt, receipt]);
        await peer.dispose();
        expect(await (await web.handler(complete())).text()).toContain('"uploadStatus":"published"');
        blockDownloads = true;
        expect(await (await web.handler(confirm())).json()).toEqual(receipt);
        const conflict = await web.handler(confirm(["Other"]));
        expect(conflict.status).toBe(400);
        expect(await conflict.text()).toContain("different selection");
        blockDownloads = false;
        const repeat = await request(previewPath, { method: "POST", headers: writeHeaders, body: previewPayload });
        expect(repeat.status).toBe(200);
        const previous = Schema.decodeUnknownSync(BudgetPreview)(await repeat.json());
        const match = previous.matchGroups[0]?.[0];
        if (!match) throw new Error("Expected the saved transaction to match");
        expect(match).toMatchObject({
          date: "2026-12-01", description: "Coffee, beans", cents: -1234, type: "expense", categories: ["Groceries"],
        });
        const update = await request("/api/budgets/import", {
          method: "POST", headers: writeHeaders, body: JSON.stringify({
            accountId: previous.accountId, assetId: previous.assetId, hash: previous.hash, confirmationId: previous.confirmationId,
            rows: previous.rows.map((row, sourceIndex) => ({ ...row, sourceIndex, updateMatch: match, type: "transfer", categories: ["Transfers"] })),
          }),
        });
        expect(update.status).toBe(200);
        expect(await update.json()).toEqual({ imported: 0, updated: 1, skipped: 0 });
        const removed = await request("/api/assets", {
          method: "DELETE",
          headers: writeHeaders,
          body: JSON.stringify({ ids: [assetId] }),
        });
        expect(removed.status).toBe(200);
        expect(publishedKeys()).toHaveLength(0);
        expect((await request(`/api/assets/${assetId}/file?download=1`)).status).toBe(404);
        assetId = undefined;
      } finally {
        try {
          if (assetId)
            await request("/api/assets", {
              method: "DELETE",
              headers: writeHeaders,
              body: JSON.stringify({ ids: [assetId] }),
            });
        } finally {
          await Promise.all([web.dispose(), peer.dispose()]);
          await Effect.runPromise(
            Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DELETE FROM budget_accounts WHERE name = ${account}`)
              .pipe(Effect.provide(DatabaseTest), Effect.provide(BunServices.layer)),
          );
        }
      }
    },
    15_000,
  );
});
