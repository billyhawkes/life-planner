import { AssetInput, assetUploadLayer } from "@krak-stack/registry/assets/asset-input/html";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { AssetList, AssetListArgsSchema } from "@krak-stack/registry/assets/queries";
import { Download } from "@krak-stack/registry/lucide-effect";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Dialog, Menu } from "effect/ui/kit";
import { Button } from "@/components/effectcn/button";
import {
  DialogBackdrop,
  DialogCloseIcon,
  DialogDescription,
  DialogPopup,
  DialogTitle,
  DialogViewport,
} from "@/components/effectcn/dialog";
import {
  MenuChevron,
  MenuItem,
  MenuPopup,
  MenuPositioner,
  MenuTrigger,
} from "@/components/effectcn/menu";
import { PlannerHttp } from "@/lib/api-client";
import { WorkoutIndex } from "../schema";
import { RefreshWorkouts, workoutQueries, workoutWrites } from "./index";

export const healthArchiveUpload = Layer.unwrap(
  Effect.map(PlannerHttp, ({ workouts }) =>
    assetUploadLayer({
      // The ZIP stays in the browser until confirmation, then goes directly to
      // the workouts endpoint. No asset or presigned upload is created.
      upload: (file) => Promise.resolve(file),
      publish: (file, signal) =>
        Effect.runPromise(
          workoutWrites.importArchive(workouts, file).pipe(
            Effect.map(() => ({
              status: "published" as const,
              // AssetInput uses this as a UI receipt; it isn't a stored asset ID.
              assetId: crypto.randomUUID(),
            })),
            Effect.catchTag("BadRequest", () =>
              Effect.succeed({
                status: "rejected" as const,
                message: "Choose a valid Apple Health ZIP archive.",
              }),
            ),
          ),
          { signal },
        ),
    }),
  ),
);

const archiveKind = (name: string) =>
  name.toLowerCase().endsWith(".zip") ? "zip"
    : name.toLowerCase().endsWith(".json") ? "json" : undefined;

export class ImportWorkoutAsset extends Command.Service<ImportWorkoutAsset>()(
  "ImportWorkoutAsset",
  {
    args: { id: Schema.String, name: Schema.String },
    error: Schema.String,
    invalidates: () => workoutQueries,
  },
) {
  static readonly live = this.toLayer(Effect.gen(function* () {
    const { workouts } = yield* PlannerHttp;
    const { assets } = yield* AssetsClient;
    return ({ id, name }) => Effect.gen(function* () {
      const kind = archiveKind(name);
      if (!kind) return yield* Effect.fail("Choose an Apple Health ZIP or workout JSON file.");
      const response = yield* assets.file({
        params: { assetId: id },
        query: { download: "1" },
        responseMode: "response-only",
      }).pipe(Effect.mapError(() => "Could not download the selected asset."));
      if (response.status !== 200)
        return yield* Effect.fail("Could not download the selected asset.");
      if (kind === "json") {
        const rows = yield* response.json.pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(WorkoutIndex)),
          Effect.mapError(() => "The selected JSON file must contain workout records."),
        );
        yield* workouts.importWorkouts({ payload: rows }).pipe(
          Effect.mapError(() => "Could not import workouts."),
        );
      } else {
        const bytes = yield* response.arrayBuffer.pipe(
          Effect.mapError(() => "Could not download the selected archive."),
        );
        yield* workoutWrites.importArchive(workouts, new File([bytes], name, {
          type: "application/zip",
        })).pipe(Effect.mapError(() => "Could not import the selected Apple Health ZIP."));
      }
    });
  }));
}

const ImportSource = Schema.Literals(["apple-health", "assets"]);
const Message = UiSchema.TaggedEnum({
  MenuChanged: { open: Schema.Boolean },
  SourcePicked: { source: ImportSource },
  Close: {},
  Picked: { id: Schema.NullOr(Schema.String) },
  ImportPicked: { id: Schema.String, name: Schema.String },
  Imported: {},
  ArchivePublished: {},
  Failed: { error: Schema.String },
});

export const WorkoutsImport = Html.component({
  name: "WorkoutsImport",
  props: Schema.Struct({}),
  model: Schema.Struct({
    menuOpen: Schema.Boolean,
    source: Schema.NullOr(ImportSource),
    dialogOpen: Schema.Boolean,
    selected: Schema.NullOr(Schema.String),
    busy: Schema.Boolean,
    imported: Schema.Boolean,
    error: Schema.String,
  }),
  message: Message,
  restore: false,
  queries: {
    library: {
      query: AssetList,
      restore: false,
      args: (): typeof AssetListArgsSchema.Type =>
        ({ scopeKey: "planner-owner:intake", showFiles: false }),
    },
  },
}).make({
  init: () => ({
    menuOpen: false, source: null, dialogOpen: false,
    selected: null, busy: false, imported: false, error: "",
  }),
  update: {
    MenuChanged: ($, { open }) => $.evolve({ menuOpen: open }),
    SourcePicked: ($, { source }) =>
      $.evolve({ menuOpen: false, source, dialogOpen: true, imported: false, error: "" }),
    Close: ($) => $.model.busy
      ? $.model
      : $.evolve({ dialogOpen: false, selected: null, error: "" }),
    Picked: ($, { id }) => $.evolve({ selected: id, imported: false, error: "" }),
    ImportPicked: ($, { id, name }) => $.model.busy || $.model.selected !== id
      ? $.model
      : $.evolve({ busy: true, imported: false, error: "" }).run(
          ImportWorkoutAsset.make({ id, name }).pipe(Command.match({
            onSuccess: () => Message.Imported(),
            onFailure: (error) => Message.Failed({ error }),
          })),
        ),
    Imported: ($) => $.evolve({
      dialogOpen: false, selected: null, busy: false, imported: true, error: "",
    }),
    ArchivePublished: ($) => $.evolve({
      dialogOpen: false, selected: null, imported: true, error: "",
    }).run(RefreshWorkouts.make({})),
    Failed: ($, { error }) => $.evolve({ busy: false, error }),
  },
  view: (h, model) => {
    const result = h.queries.library;
    const assets = AsyncResult.isSuccess(result)
      ? result.value.items.filter(({ name }) => archiveKind(name) !== undefined)
        .map(({ id, name, mimeType }) => ({ id, name, mimeType }))
      : [];
    const selected = assets.find(({ id }) => id === model.selected);
    const items = [
      { value: "apple-health", label: "Apple Health" },
      ...(assets.length ? [{ value: "assets", label: "From Assets" }] : []),
    ];
    const appleHealth = model.source === "apple-health";
    return h.div.class("grid gap-1").children(
      Menu(h, {
        props: { open: model.menuOpen, items, align: "end", disabled: model.busy },
        onEmit: (event) => {
          switch (event._tag) {
            case "RequestedOpen": return Message.MenuChanged({ open: true });
            case "RequestedClose": return Message.MenuChanged({ open: false });
            case "Picked":
              return event.value === "apple-health" || event.value === "assets"
                ? Message.SourcePicked({ source: event.value })
                : undefined;
          }
        },
        view: (menu) => h.div.children(
          MenuTrigger(h, menu).children(Download(h), "Import", MenuChevron(h)),
          MenuPositioner(h, menu).children(
            MenuPopup(h, menu).attr("aria-label", "Import workouts").children(
              items.map(({ value, label }) => MenuItem(h, menu, { value }).key(value).children(label)),
            ),
          ),
        ),
      }),
      Dialog(h, {
        props: { open: model.dialogOpen, disablePointerDismissal: model.busy },
        onEmit: (event) => event._tag === "RequestedClose" ? Message.Close() : undefined,
        view: (dialog) => dialog.portal(h.div)?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog).children(
            DialogPopup(h, dialog).children(
               DialogTitle(h, dialog, { class: "pr-8" }).children(appleHealth ? "Import Apple Health" : "Import from Assets"),
               DialogCloseIcon(h, dialog).attr("disabled", model.busy ? "" : undefined),
              appleHealth
                ? h.div.class("grid gap-3").children(
                    DialogDescription(h, dialog).children("Import workouts from a ZIP without saving it to Assets."),
                     model.dialogOpen && AssetInput(h, {
                       key: "apple-health",
                       props: {
                           label: "Apple Health ZIP",
                           accept: ".zip",
                           uploadMode: "inline",
                           uploader: {
                           processingLabel: "Importing workouts…",
                           messages: {
                             en: {
                               upload: "Import Apple Health",
                               uploadError: "Could not import workouts. Try again.",
                               publishError: "Could not import workouts. Try again.",
                             },
                           },
                         },
                       },
                        onEmit: (event) => event._tag === "Published" ? Message.ArchivePublished() : undefined,
                    }),
                  )
                 : model.source === "assets" && AssetInput(h, {
                     key: "assets",
                    props: {
                      label: "Workout import source",
                      value: selected?.id,
                      assets,
                      disabled: model.busy,
                    },
                    onEmit: (event) => event._tag === "Changed"
                      ? Message.Picked({ id: event.ids[0] ?? null })
                      : undefined,
                  }),
              model.error && h.p.attr("role", "alert").children(model.error),
              model.busy && h.p.attr("role", "status").children("Importing workouts…"),
               !appleHealth && selected &&
                 h.div.class("flex justify-end").children(
                   Button(h, {
                     props: { disabled: model.busy },
                     onPress: Message.ImportPicked({ id: selected.id, name: selected.name }),
                   }).children("Import selected asset"),
                 ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
      }),
      model.imported && h.p.attr("role", "status").children("Workouts imported."),
    );
  },
});
