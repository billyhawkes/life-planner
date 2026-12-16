import { AssetInput } from "@krak-stack/registry/assets/asset-input/html";
import { AssetTable } from "@krak-stack/registry/assets/asset-table/html";
import type { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { AssetLibraryActions } from "@krak-stack/registry/assets/library";
import { AssetList, type AssetListArgsSchema } from "@krak-stack/registry/assets/queries";
import { AssetRenamePayloadSchema } from "@krak-stack/registry/assets/schema";
import { SidebarPageHeader } from "@krak-stack/registry/sidebar-layout/html";
import { Effect, Schema, type Layer } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, type Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { modal } from "@/components/editor";
import { Button } from "@/components/effectcn/button";
import { Input } from "@/components/effectcn/input";

// The published component erases its requirements; connected mode uses this layer.
const IntakeAssetTable: Component.Mountable<
  Component.Props<typeof AssetTable>,
  Component.Events<typeof AssetTable>,
  Layer.Success<typeof assetLibraryLayer>
> = AssetTable;

const tableAccess = {
  scopeKey: "planner-owner:intake",
  permissions: ["list", "read", "create", "delete"],
} as const;

const Message = UiSchema.TaggedEnum({
  Edit: { id: Schema.String },
  Change: { name: Schema.String },
  Save: {},
  Close: {},
  Saved: { success: Schema.Boolean },
});

export class RenamePlannerAsset extends Command.Service<RenamePlannerAsset>()("RenamePlannerAsset", {
  args: { id: Schema.String, name: Schema.String },
  error: Schema.String,
}) {
  static readonly live = this.toLayer(Effect.map(AssetLibraryActions, (actions) => ({ id, name }) =>
    actions.rename(id, name).pipe(Effect.mapError(() => "Could not rename the asset.")),
  ));
}

// Use the table's custom edit action instead of its update permission, which
// would also expose file replacement.
const PlannerAssetTable = Html.component({
  name: "PlannerAssetTable",
  props: Schema.Struct({}),
  model: Schema.NullOr(Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    status: Schema.Literals(["editing", "invalid", "saving", "failed"]),
  })),
  message: Message,
  restore: false,
  queries: {
    library: {
      query: AssetList,
      restore: false,
      args: (): typeof AssetListArgsSchema.Type => ({ scopeKey: tableAccess.scopeKey, showFiles: true }),
    },
  },
}).make({
  init: () => null,
  update: {
    Edit: ({ model, queries }, { id }) => {
      const library = queries.library;
      const asset = AsyncResult.isSuccess(library) ? library.value.items.find((item) => item.id === id) : undefined;
      return model ?? (asset ? { id, name: asset.name, status: "editing" } : null);
    },
    Change: ({ model }, { name }) => model && model.status !== "saving" ? { ...model, name, status: "editing" } : model,
    Close: ({ model }) => model?.status === "saving" ? model : null,
    Save: ($) => {
      const { model } = $;
      if (!model || model.status === "saving") return model;
      const name = model.name.trim();
      if (!Schema.is(AssetRenamePayloadSchema)({ name })) return { ...model, status: "invalid" };
      return $.set({ ...model, status: "saving" }).run(
        RenamePlannerAsset.make({ id: model.id, name }).pipe(Command.match({
          onSuccess: () => Message.Saved({ success: true }),
          onFailure: () => Message.Saved({ success: false }),
        })),
      );
    },
    Saved: ({ model }, { success }) => !model || success ? null : { ...model, status: "failed" },
  },
  view: (h, edit) => h.div.children(
    // The registry ties table drop uploads to its built-in trigger. Hide only
    // that trigger; Create opens the uploader independently.
    h.div.class("[&_:has(>label.sr-only)>div>button[aria-haspopup=dialog]]:hidden").children(IntakeAssetTable(h, {
      props: {
        dialogCloseIcon: true,
        access: tableAccess,
        actions: ["edit"],
        messages: { en: { title: "Statements and exports" } },
      },
      onEmit: (event) => event._tag === "ActionRequested" && event.action === "edit"
        ? Message.Edit({ id: event.assetId })
        : undefined,
    })),
    edit && modal(h, {
      title: "Rename asset",
      open: true,
      close: Message.Close(),
      exited: Message.Close(),
      busy: edit.status === "saving",
      body: () => h.form.class("grid gap-4").on("submit", Message.Save()).children(
        h.label.class("grid gap-2").children(
          "Name",
          Input(h, {
            props: { value: edit.name },
            onUpdate: ({ value }) => Message.Change({ name: value }),
          }).attr("disabled", edit.status === "saving" ? "" : undefined),
        ),
        (edit.status === "invalid" || edit.status === "failed") && h.p.attr("role", "alert").children(
          edit.status === "invalid"
            ? "Enter a name of 1–255 characters without slashes or control characters."
            : "Could not rename the asset. Try again.",
        ),
        Button(h, { props: { type: "submit", disabled: edit.status === "saving" }, class: "justify-self-end" })
          .children("Save"),
      ),
    }),
  ),
});

export const AssetsView = <Msg>(h: Html.H<Msg>) => h.div.class("grid min-w-0 gap-4").children(
  SidebarPageHeader(h, {
    props: {
      title: "Assets",
      description: "Store and manage original files.",
    },
  }),
  PlannerAssetTable(h, { props: {} }),
);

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
      access: { scopeKey: tableAccess.scopeKey, permissions: ["create"] },
      multiple: true,
      uploadMode: "inline",
    },
  }),
});
