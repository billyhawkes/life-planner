import { AssetInput } from "@krak-stack/registry/assets/asset-input/html";
import { AssetTable } from "@krak-stack/registry/assets/asset-table/html";
import type { Html } from "effect/ui/html";
import { modal } from "@/components/editor/modal";
import { assetAccess } from "../access";

export const AssetsView = <Msg>(h: Html.H<Msg>) => AssetTable(h, {
  props: {
    access: assetAccess,
    dialogCloseIcon: true,
    showUploadTrigger: false,
    messages: { en: { title: "Statements and exports" } },
  },
});

export const AssetUploadDialog = <Msg>(h: Html.H<Msg>, close: Msg) => modal(h, {
  key: "asset-upload",
  title: "Upload files",
  open: true,
  close,
  exited: close,
  busy: false,
  body: () => AssetInput(h, {
    props: {
      label: "Files",
      access: { scopeKey: assetAccess.scopeKey, permissions: ["create"] },
      multiple: true,
      uploadMode: "inline",
    },
  }),
});
