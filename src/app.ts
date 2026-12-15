import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { readFile } from "node:fs/promises";
import { buildBrowser } from "../scripts/build-browser";
import { intakeRoutes } from "@/services/assets/api.builder";
import {
  apiRoutes,
  pageRoutes,
  plannerServices,
  plannerTimeZone,
} from "@/http";
import shell from "../index.html" with { type: "text" };
import icon180 from "../public/icon-180.png" with { type: "file" };
import icon192 from "../public/icon-192.png" with { type: "file" };
import icon512 from "../public/icon-512.png" with { type: "file" };
import iconSvg from "../public/icon.svg" with { type: "text" };
import manifest from "../public/manifest.webmanifest" with { type: "text" };
import pwa from "../public/pwa.js" with { type: "text" };
import serviceWorker from "../public/service-worker.js" with { type: "text" };

const readAsset = (path: string) => readFile(new URL(path, import.meta.url));
const plannerUi = Effect.promise(async () => {
  // Source runs (including tests) build on demand; deployed builds ship the bundle.
  if (import.meta.file === "server.js")
    return HttpServerResponse.text(
      (await readAsset("./planner-ui.js")).toString("utf8"),
      {
        contentType: "text/javascript",
        headers: { "Cache-Control": "no-cache" },
      },
    );
  const { outputs } = await buildBrowser();
  return HttpServerResponse.text(await outputs[0].text(), {
    contentType: "text/javascript",
    headers: { "Cache-Control": "no-store" },
  });
});
const [icon180Bytes, icon192Bytes, icon512Bytes] = await Promise.all(
  [icon180, icon192, icon512].map(readAsset),
);
const page = HttpServerResponse.html(
  // Bun's text loader returns the source, despite the default .html bundle type.
  String(shell)
    .replace(
      '<html lang="en">',
      `<html lang="en" data-planner-time-zone="${plannerTimeZone()}">`,
    )
    .replace(
      '<script type="module" src="/src/app/dev.ts"></script>',
      '<link rel="stylesheet" href="/planner.css" />\n    <script type="module" src="/planner-ui.js"></script>',
    )
    .replace(
      "<!-- pwa -->",
      process.env.NODE_ENV === "production"
        ? '<script type="module" src="/pwa.js"></script>'
        : "",
    )
    .replace("<!--app-html-->", ""),
);

export const applicationRoutes = Layer.mergeAll(
  apiRoutes,
  pageRoutes(page),
  intakeRoutes(page),
  HttpRouter.add("GET", "/planner-ui.js", plannerUi),
  HttpRouter.add(
    "GET",
    "/planner.css",
    Effect.promise(async () =>
      HttpServerResponse.text(
        (
          await readAsset(
            import.meta.file === "server.js"
              ? "./planner.css"
              : "../dist/planner.css",
          )
        ).toString("utf8"),
        { contentType: "text/css", headers: { "Cache-Control": "no-cache" } },
      ),
    ),
  ),
  HttpRouter.add(
    "GET",
    "/icon.svg",
    HttpServerResponse.text(iconSvg, { contentType: "image/svg+xml" }),
  ),
  HttpRouter.add(
    "GET",
    "/manifest.webmanifest",
    HttpServerResponse.text(manifest, {
      contentType: "application/manifest+json",
      headers: { "Cache-Control": "public, max-age=3600" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/pwa.js",
    HttpServerResponse.text(pwa, { contentType: "text/javascript" }),
  ),
  HttpRouter.add(
    "GET",
    "/service-worker.js",
    HttpServerResponse.text(serviceWorker, {
      contentType: "text/javascript",
      headers: {
        "Cache-Control": "no-cache",
        "Service-Worker-Allowed": "/",
      },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-180.png",
    HttpServerResponse.uint8Array(icon180Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-192.png",
    HttpServerResponse.uint8Array(icon192Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-512.png",
    HttpServerResponse.uint8Array(icon512Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
);

export const AppLive = applicationRoutes.pipe(
  HttpRouter.provideRequest(plannerServices),
);
