import { expect, it } from "@effect/vitest";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { AppApi } from "@/api";
import { PlannerHttp } from "@/lib/api-client";
import { Intake, intakeClientLayer } from "@/services/assets/client";
import {
  healthArchiveUpload,
  ImportWorkoutAsset,
  WorkoutsImport,
} from "@/services/workouts/client/import-form";
import type { Workout } from "@/services/workouts/schema";

const baseUrl = "http://localhost";
const importButton = HtmlLocator.role("button", { name: /^Import$/ });
const appleHealthItem = HtmlLocator.role("menuitem", { name: "Apple Health" });
const assetsItem = HtmlLocator.role("menuitem", { name: "From Assets" });
const importDialog = HtmlLocator.role("dialog", { name: "Import Apple Health" });
const confirmImport = Locator.inside(importDialog, HtmlLocator.role("button", { name: "Import Apple Health" }));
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
    if (!(archive instanceof File))
      return Effect.die("Missing archive file");
    return Effect.succeed(HttpClientResponse.fromWeb(request,
      archive.name === "export.zip"
        ? Response.json({ imported: 1, plansReplaced: 0 })
        : Response.json({ _tag: "BadRequest" }, { status: 400 }),
    ));
  }
  if (url.pathname === `/api/assets/${archiveId}/file`) {
    expect(url.searchParams.get("download")).toBe("1");
    return Effect.succeed(HttpClientResponse.fromWeb(request, new Response("fixture")));
  }
  if (url.pathname === `/api/assets/${jsonId}/file`) {
    expect(url.searchParams.get("download")).toBe("1");
    return Effect.succeed(HttpClientResponse.fromWeb(request, Response.json([workout])));
  }
  if (url.pathname === "/api/workouts/import") {
    expect(request.method).toBe("POST");
    if (request.body._tag !== "Uint8Array")
      return Effect.die("Expected a JSON request");
    expect(JSON.parse(new TextDecoder().decode(request.body.body))).toEqual([workout]);
    return Effect.succeed(
      HttpClientResponse.fromWeb(request, Response.json({ imported: 1, plansReplaced: 0 })),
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
            id: archiveId, name: "export.zip", mimeType: "application/zip", byteSize: 7,
            createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
          },
          {
            id: jsonId, name: "workouts.json", mimeType: "application/json", byteSize: 256,
            createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        stats: { assetCount: 3, storageUsedBytes: 305 },
      }),
    ),
  );
});

const importTestLayer = (http: typeof client) => Layer.mergeAll(
  TestHost.layer(),
  intakeClientLayer(baseUrl),
  Layer.merge(healthArchiveUpload, ImportWorkoutAsset.live).pipe(
    Layer.provide(Layer.effect(PlannerHttp, HttpApiClient.make(AppApi, { baseUrl }))),
    Layer.provide(AssetsClient.layer({ baseUrl })),
  ),
).pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, http)));
const testLayer = importTestLayer(client);

it.layer(testLayer)("Document intake", (it) => {
  it.effect("shows the document library in the planner sidebar layout", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Intake, {});
      yield* play.expect(HtmlLocator.role("heading", { name: "Assets" })).toExist();
      yield* play.expect(HtmlLocator.role("link", { name: "Assets" }))
        .toHaveAttribute("href", "/assets");
      yield* play.expect(HtmlLocator.role("cell", { name: /Statement\.pdf/ })).toExist();
    }),
  );
  it.effect("opens the file uploader from the header button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Intake, {});
      yield* play.click(HtmlLocator.role("button", { name: /^Upload$/ }));
      const dialog = HtmlLocator.role("dialog", { name: "Upload files" });
      yield* play.expect(dialog).toExist();
      yield* play.click(Locator.inside(dialog, HtmlLocator.role("button", { name: "Close" })));
      yield* play.expect(dialog).toBeAbsent();
    }),
  );
});

it.layer(testLayer)("Workouts import", (it) => {
  it.effect("imports a health ZIP without sending it to the file library", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.click(appleHealthItem);
      yield* play.expect(confirmImport).toBeAbsent();
      yield* play.drop(HtmlLocator.label("Choose file"), {
        files: [new File(["fixture"], "export.zip", { type: "application/zip" })],
      });
      yield* play.expect(importDialog).toExist();
      yield* play.expect(HtmlLocator.role("dialog", { name: "Upload files" })).toBeAbsent();
      yield* play.click(confirmImport);
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
      yield* play.expect(importDialog).toBeAbsent();
    }),
  );
  it.effect("discards a staged ZIP when closing the import dialog", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.click(appleHealthItem);
      yield* play.drop(HtmlLocator.label("Choose file"), {
        files: [new File(["fixture"], "export.zip", { type: "application/zip" })],
      });
      yield* play.click(Locator.inside(importDialog, HtmlLocator.role("button", { name: "Close" })));
      yield* play.expect(importDialog).toBeAbsent();
      yield* play.click(importButton);
      yield* play.click(appleHealthItem);
      yield* play.expect(importDialog).toExist();
      yield* play.expect(confirmImport).toBeAbsent();
    }),
  );
  it.effect("shows a failed import in the dialog so another ZIP can be chosen", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.click(appleHealthItem);
      yield* play.drop(HtmlLocator.label("Choose file"), {
        files: [new File(["invalid"], "broken.zip", { type: "application/zip" })],
      });
      yield* play.click(confirmImport);
      yield* play.expect(Locator.inside(importDialog,
        Locator.text("Choose a valid Apple Health ZIP archive."),
      )).toExist();
    }),
  );
  it.effect("imports a selected archive from Assets after confirmation", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.click(assetsItem);
      yield* play.click(HtmlLocator.role("combobox", { name: "Choose asset" }));
      yield* play.expect(HtmlLocator.role("option", { name: /Statement\.pdf/ })).toBeAbsent();
      yield* play.click(HtmlLocator.role("option", { name: /export\.zip/ }));
      yield* play.click(HtmlLocator.role("button", { name: "Import selected asset" }));
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
    }),
  );
  it.effect("imports a selected workout JSON file from Assets", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.click(assetsItem);
      yield* play.click(HtmlLocator.role("combobox", { name: "Choose asset" }));
      yield* play.click(HtmlLocator.role("option", { name: /workouts\.json/ }));
      yield* play.click(HtmlLocator.role("button", { name: "Import selected asset" }));
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
    }),
  );
});

const disabledAssetsClient = HttpClient.make((request, url) =>
  url.pathname === "/api/assets"
    ? Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 404 })))
    : client.execute(request),
);

it.layer(importTestLayer(disabledAssetsClient))("Workouts without Assets", (it) => {
  it.effect("still imports a local Apple Health ZIP", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(WorkoutsImport, {});
      yield* play.click(importButton);
      yield* play.expect(assetsItem).toBeAbsent();
      yield* play.click(appleHealthItem);
      yield* play.drop(HtmlLocator.label("Choose file"), {
        files: [new File(["fixture"], "export.zip", { type: "application/zip" })],
      });
      yield* play.click(confirmImport);
      yield* play.expect(Locator.text("Workouts imported.")).toExist();
    }),
  );
});
