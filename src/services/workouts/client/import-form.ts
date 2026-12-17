import { AssetInput, assetUploadLayer } from "@krak-stack/registry/assets/asset-input/html";
import { AssetsClient } from "@krak-stack/registry/assets/client";
import { AssetList, AssetListArgsSchema } from "@krak-stack/registry/assets/queries";
import { Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { LifePlannerApiClient } from "@/api-client";
import { WorkoutIndex } from "../schema";
import { importWorkoutArchive, RefreshWorkouts, workoutQueries } from "./index";

export const healthArchiveUpload = Layer.unwrap(
  Effect.map(LifePlannerApiClient, ({ workouts }) =>
    assetUploadLayer({
      // The ZIP stays in the browser until confirmation, then goes directly to
      // the workouts endpoint. No asset or presigned upload is created.
      upload: (file) => Promise.resolve(file),
      publish: (file, signal) =>
        Effect.runPromise(
          importWorkoutArchive(workouts, file).pipe(
            Effect.flatMap(() => Effect.gen(function* () {
              const random = yield* SecureRandom.SecureRandom;
              // AssetInput uses this as a UI receipt; it isn't a stored asset ID.
              return { status: "published" as const, assetId: yield* random.uuidV4() };
            })),
            Effect.catchTag("BadRequest", () =>
              Effect.succeed({
                status: "rejected" as const,
                message: "Choose a valid Apple Health ZIP archive.",
              }),
            ),
            Effect.provide(SecureRandom.layerWebCrypto),
          ),
          { signal },
        ),
    }),
  ),
);

const WorkoutAssetMime = Schema.Literals(["application/zip", "application/json"]);

export class ImportWorkoutAsset extends Command.Service<ImportWorkoutAsset>()(
  "ImportWorkoutAsset",
  {
    args: { id: Schema.String, mimeType: WorkoutAssetMime },
    error: Schema.String,
    invalidates: () => workoutQueries,
  },
) {
  static readonly live = this.toLayer(Effect.gen(function* () {
    const { workouts } = yield* LifePlannerApiClient;
    const { assets } = yield* AssetsClient;
    return ({ id, mimeType }) => Effect.gen(function* () {
      const response = yield* assets.file({
        params: { assetId: id },
        query: { download: "1" },
        responseMode: "response-only",
      }).pipe(Effect.mapError(() => "Could not download the selected asset."));
      if (response.status !== 200)
        return yield* Effect.fail("Could not download the selected asset.");
      if (mimeType === "application/json") {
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
        yield* importWorkoutArchive(workouts, new File([bytes], "export.zip", {
          type: "application/zip",
        })).pipe(Effect.mapError(() => "Could not import the selected Apple Health ZIP."));
      }
    });
  }));
}

const Events = UiSchema.TaggedEnum({
  Imported: {},
  BusyChanged: { busy: Schema.Boolean },
  Back: {},
});
const Message = UiSchema.TaggedEnum({
  Back: {},
  Picked: { id: Schema.NullOr(Schema.String) },
  ImportPicked: { id: Schema.String, mimeType: WorkoutAssetMime },
  Imported: {},
  ArchivePublished: {},
  Failed: { error: Schema.String },
});

export const WorkoutsImport = Html.component({
  name: "WorkoutsImport",
  props: Schema.Struct({}),
  model: Schema.Struct({
    selected: Schema.NullOr(Schema.String),
    busy: Schema.Boolean,
    imported: Schema.Boolean,
    error: Schema.String,
  }),
  message: Message,
  events: Events,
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
    selected: null, busy: false, imported: false, error: "",
  }),
  update: {
    Back: ($) => $.emit(Events.Back()),
    Picked: ($, { id }) => $.evolve({ selected: id, imported: false, error: "" }),
    ImportPicked: ($, { id, mimeType }) => $.model.busy || $.model.selected !== id
      ? $.model
      : $.evolve({ busy: true, imported: false, error: "" }).emit(Events.BusyChanged({ busy: true })).run(
          ImportWorkoutAsset.make({ id, mimeType }).pipe(Command.match({
            onSuccess: () => Message.Imported(),
            onFailure: (error) => Message.Failed({ error }),
          })),
        ),
    Imported: ($) => $.evolve({
      selected: null, busy: false, imported: true, error: "",
    }).emit(Events.Imported()),
    ArchivePublished: ($) => $.evolve({
      selected: null, imported: true, error: "",
    }).run(RefreshWorkouts.make({})).emit(Events.Imported()),
    Failed: ($, { error }) => $.evolve({ busy: false, error }).emit(Events.BusyChanged({ busy: false })),
  },
  view: (h, model) => {
    const result = h.queries.library;
    const assets = AsyncResult.isSuccess(result)
      ? result.value.items.flatMap(({ id, name, mimeType }) =>
          Schema.is(WorkoutAssetMime)(mimeType) ? [{ id, name, mimeType }] : [],
        )
      : [];
    const selected = assets.find(({ id }) => id === model.selected);
    if (model.imported) return h.p.attr("role", "status").children("Workouts imported.");
    return h.div.class("grid gap-3").children(
      h.p.class("text-sm text-muted-foreground").children("Import workouts from a ZIP without saving it to Assets."),
      AssetInput(h, {
        key: "apple-health",
        props: {
          label: "Apple Health ZIP",
          accept: ".zip",
          uploadMode: "inline",
          disabled: model.busy,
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
      assets.length > 0 && h.div.class("grid gap-2 border-t pt-3").children(
        h.p.class("text-sm text-muted-foreground").children("Or import a ZIP or workout JSON file from Assets."),
        AssetInput(h, {
          key: "assets",
          props: { label: "Workout import source", value: selected?.id, assets, disabled: model.busy },
          onEmit: (event) => event._tag === "Changed"
            ? Message.Picked({ id: event.ids[0] ?? null })
            : undefined,
        }),
        selected && Button(h, {
          props: { disabled: model.busy },
          onPress: Message.ImportPicked({ id: selected.id, mimeType: selected.mimeType }),
        }).class("justify-self-end").children("Import selected asset"),
      ),
      model.error && h.p.attr("role", "alert").children(model.error),
      model.busy && h.p.attr("role", "status").children("Importing workouts…"),
      Button(h, {
        variant: "outline", props: { disabled: model.busy }, onPress: Message.Back(),
      }).class("justify-self-start").children("Back to workout"),
    );
  },
});
