import { AssetInput } from "@krak-stack/registry/assets/asset-input/html";
import { AssetTable } from "@krak-stack/registry/assets/asset-table/html";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import {
  SidebarLayout,
  SidebarPageHeader,
} from "@krak-stack/registry/sidebar-layout/html";
import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import type { Component } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { sidebarBrand, sidebarGroups } from "@/app/sidebar";
import { assetsPath } from "@/routes/assets/route";

// The published component erases its requirements; connected mode uses this layer.
const IntakeAssetTable: Component.Mountable<
  Component.Props<typeof AssetTable>,
  Component.Events<typeof AssetTable>,
  Layer.Success<typeof assetLibraryLayer>
> = AssetTable;

// Connected AssetInput provides RunAssetUpload internally when given create access.
const IntakeAssetInput = AssetInput as Component.Mountable<
  Component.Props<typeof AssetInput>,
  Component.Events<typeof AssetInput>,
  Layer.Success<typeof assetLibraryLayer>
>;

export const Intake = Html.component({
  name: "DocumentIntake",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: {},
  view: (h) => SidebarLayout(h, {
    props: {
      currentPath: assetsPath,
      contentClassName: "mx-auto grid w-full max-w-[92rem] min-w-0 content-start gap-4 p-[clamp(1rem,3vw,2.25rem)]",
      groups: sidebarGroups,
    },
    slots: {
      sidebarHeader: sidebarBrand(h),
      content: [
        SidebarPageHeader(h, {
          props: {
            title: "Assets",
            description: "Store and manage original files.",
          },
          slots: {
            actions: h.div.class("flex flex-wrap items-center gap-2").children(
              IntakeAssetInput(h, {
                key: "library-upload",
                props: {
                  label: "Upload files",
                  multiple: true,
                  uploadTrigger: "button",
                  dialogCloseIcon: true,
                  access: { scopeKey: "planner-owner:intake", permissions: ["create"] },
                },
              }),
            ),
          },
        }),
        IntakeAssetTable(h, {
          props: {
            dialogCloseIcon: true,
            access: {
              scopeKey: "planner-owner:intake",
              permissions: ["list", "read", "delete"],
            },
            messages: { en: { title: "Statements and exports" } },
          },
        }),
      ],
    },
  }),
});

export const intakeClientLayer = (baseUrl: string) =>
  assetLibraryLayer.pipe(
    Layer.provide(AssetsClient.layer({ baseUrl })),
  );

export const mountIntake = () => {
  const root = document.getElementById("planner-app");
  if (!root) return;
  // Keep document names, file references, and signed URLs out of devtools.
  BrowserHost.mount(Intake, {}, root).pipe(
    Layer.provide(intakeClientLayer(window.location.origin)),
    Layer.provide(FetchHttpClient.layer),
    Layer.launch,
    Effect.runFork,
  );
};
