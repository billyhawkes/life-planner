import { expect, it } from "@effect/vitest";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { Html } from "effect/ui/html";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { AssetsView, RenamePlannerAsset } from "@/services/assets/client";
import {
  healthArchiveUpload,
  ImportWorkoutAsset,
  WorkoutsImport,
} from "@/services/workouts/client/import-form";
import type { Workout } from "@/services/workouts/schema";

const baseUrl = "http://localhost";
const assetPicker = HtmlLocator.role("combobox", { name: "Choose asset" });
const confirmImport = HtmlLocator.role("button", {
  name: "Import Apple Health",
});
const archiveId = "b7b7beab-8871-49d5-a0c0-a0b8b7eb1287";
const jsonId = "627191a0-68a5-4192-b093-81329de79446";
const workout: Workout = {
  id: "fixture-run",
  activityType: "running",
  status: "completed",
  startDate: "2026-12-01T12:00:00.000Z",
  endDate: "2026-12-01T12:30:00.000Z",
  durationMinutes: 30,
  sourceName: "Fixture",
  indoor: false,
};
const client = HttpClient.make((request, url) => {
  if (url.pathname === "/api/workouts/archive") {
    expect(request.method).toBe("POST");
    if (request.body._tag !== "FormData")
      return Effect.die("Expected a multipart archive");
    const archive = request.body.formData.get("archive");
    if (!(archive instanceof File)) return Effect.die("Missing archive file");
    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        archive.name === "export.zip"
          ? Response.json({ imported: 1, plansReplaced: 0 })
          : Response.json({ _tag: "BadRequest" }, { status: 400 }),
      ),
    );
  }
  if (url.pathname === `/api/assets/${archiveId}/file`) {
    expect(url.searchParams.get("download")).toBe("1");
    return Effect.succeed(
      HttpClientResponse.fromWeb(request, new Response("fixture")),
    );
  }
  if (url.pathname === `/api/assets/${jsonId}/file`) {
    expect(url.searchParams.get("download")).toBe("1");
    return Effect.succeed(
      HttpClientResponse.fromWeb(request, Response.json([workout])),
    );
  }
  if (url.pathname === "/api/workouts/import") {
    expect(request.method).toBe("POST");
    if (request.body._tag !== "Uint8Array")
      return Effect.die("Expected a JSON request");
    expect(
      Schema.decodeSync(Schema.fromJsonString(Schema.Json))(
        new TextDecoder().decode(request.body.body),
      ),
    ).toEqual([workout]);
    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        Response.json({ imported: 1, plansReplaced: 0 }),
      ),
    );
  }
  expect(request.method).toBe("GET");
  expect(url.pathname).toBe("/api/assets");
  return Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      Response.json({
        items: [
          {
            id: "f165d97b-39af-477a-b918-ca3fbbeb7fe0",
            name: "Statement.pdf",
            mimeType: "application/pdf",
            byteSize: 42,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
          {
            id: archiveId,
            name: "Health export",
            mimeType: "application/zip",
            byteSize: 7,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
          {
            id: jsonId,
            name: "Workout records",
            mimeType: "application/json",
            byteSize: 256,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        stats: { assetCount: 3, storageUsedBytes: 305 },
      }),
    ),
  );
});

const importTestLayer = (http: typeof client) =>
  Layer.mergeAll(
    TestHost.layer(),
    Layer.merge(RenamePlannerAsset.layer, assetLibraryLayer).pipe(
      Layer.provide(AssetsClient.layer({ baseUrl })),
    ),
    Layer.merge(healthArchiveUpload, ImportWorkoutAsset.live).pipe(
      Layer.provide(
        Layer.effect(
          LifePlannerApiClient,
          HttpApiClient.make(LifePlannerApi, { baseUrl }),
        ),
      ),
      Layer.provide(AssetsClient.layer({ baseUrl })),
    ),
  ).pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, http)));
const testLayer = importTestLayer(client);

const AssetsPage = Html.component({
  name: "AssetsPageTest",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
}).make({ init: () => null, update: {}, view: (h) => AssetsView(h) });

it.effect(
  "renames an asset from its row menu without offering replacement",
  () =>
    Effect.gen(function* () {
      let name = "Statement.pdf";
      const http = HttpClient.make((request, url) => {
        if (request.method === "PATCH") {
          expect(url.pathname).toBe(`/api/assets/${archiveId}`);
          if (request.body._tag !== "Uint8Array")
            return Effect.die("Expected a JSON rename");
          expect(
            Schema.decodeSync(Schema.fromJsonString(Schema.Json))(
              new TextDecoder().decode(request.body.body),
            ),
          ).toEqual({ name: "December.pdf" });
          name = "December.pdf";
          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(null, { status: 204 }),
            ),
          );
        }
        expect(request.method).toBe("GET");
        expect(url.pathname).toBe("/api/assets");
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            Response.json({
              items: [
                {
                  id: archiveId,
                  name,
                  mimeType: "application/pdf",
                  byteSize: 42,
                  createdAt: "2026-12-01T00:00:00.000Z",
                  updatedAt: "2026-12-01T00:00:00.000Z",
                },
              ],
              stats: { assetCount: 1, storageUsedBytes: 42 },
            }),
          ),
        );
      });
      yield* Effect.gen(function* () {
        const play = yield* HtmlPlay.make(AssetsPage, {});
        yield* play.click(
          HtmlLocator.role("button", { name: "Actions: Statement.pdf" }),
        );
        yield* play
          .expect(HtmlLocator.role("menuitem", { name: "Replace" }))
          .toBeAbsent();
        yield* play.click(HtmlLocator.role("menuitem", { name: "Edit" }));
        const dialog = HtmlLocator.role("dialog", { name: "Rename asset" });
        const input = Locator.inside(dialog, HtmlLocator.label("Name"));
        yield* play.expect(input).toHaveValue("Statement.pdf");
        yield* play.type(input, "December.pdf");
        yield* play.click(HtmlLocator.role("button", { name: "Save" }));
        yield* play.expect(dialog).toBeAbsent();
        yield* play
          .expect(HtmlLocator.role("cell", { name: "December.pdf" }))
          .toExist();
      }).pipe(Effect.provide(importTestLayer(http)));
    }),
);

it.layer(testLayer)("Workouts import", (it) => {
  it.effect("imports a health ZIP without sending it to the file library", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.expect(confirmImport).toBeAbsent();
      yield* play.drop(HtmlLocator.label("Choose file"), {
        files: [
          new File(["fixture"], "export.zip", { type: "application/zip" }),
        ],
      });
      yield* play
        .expect(HtmlLocator.role("dialog", { name: "Upload files" }))
        .toBeAbsent();
      yield* play.click(confirmImport);
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
      yield* play.expect(confirmImport).toBeAbsent();
    }),
  );
  it.effect(
    "shows a failed import in the dialog so another ZIP can be chosen",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(WorkoutsImport, {});
        yield* play.drop(HtmlLocator.label("Choose file"), {
          files: [
            new File(["invalid"], "broken.zip", { type: "application/zip" }),
          ],
        });
        yield* play.click(confirmImport);
        yield* play
          .expect(Locator.text("Choose a valid Apple Health ZIP archive."))
          .toExist();
      }),
  );
  it.effect("imports a renamed archive from Assets after confirmation", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(assetPicker);
      yield* play
        .expect(HtmlLocator.role("option", { name: /Statement\.pdf/ }))
        .toBeAbsent();
      yield* play.click(HtmlLocator.role("option", { name: /Health export/ }));
      yield* play.click(
        HtmlLocator.role("button", { name: "Import selected asset" }),
      );
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
    }),
  );
  it.effect("imports a renamed workout JSON file from Assets", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(assetPicker);
      yield* play.click(
        HtmlLocator.role("option", { name: /Workout records/ }),
      );
      yield* play.click(
        HtmlLocator.role("button", { name: "Import selected asset" }),
      );
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
    }),
  );
});

const disabledAssetsClient = HttpClient.make((request, url) =>
  url.pathname === "/api/assets"
    ? Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(null, { status: 404 }),
        ),
      )
    : client.execute(request),
);

it.layer(importTestLayer(disabledAssetsClient))(
  "Workouts without Assets",
  (it) => {
    it.effect("still imports a local Apple Health ZIP", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(WorkoutsImport, {});
        yield* play.expect(assetPicker).toBeAbsent();
        yield* play.drop(HtmlLocator.label("Choose file"), {
          files: [
            new File(["fixture"], "export.zip", { type: "application/zip" }),
          ],
        });
        yield* play.click(confirmImport);
        yield* play.expect(Locator.text("Workouts imported.")).toExist();
      }),
    );
  },
);
