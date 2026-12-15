import { AssetInput, assetUploadLayer } from "@krak-stack/assets/asset-input/html";
import { AssetsClient } from "@krak-stack/assets/client";
import { AssetList, AssetListArgsSchema } from "@krak-stack/assets/queries";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { LoadPlanner } from "@/app/queries";
import { Button } from "@/components/effectcn/button";
import { PlannerHttp } from "@/lib/api-client";
import { WorkoutIndex } from "../schema";
import { workoutWrites } from "./index";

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

const Message = UiSchema.TaggedEnum({
  Picked: { id: Schema.NullOr(Schema.String) },
  ImportPicked: { id: Schema.String, name: Schema.String },
  Imported: {},
  Failed: { error: Schema.String },
});
const refreshWorkouts = Command.make("RefreshWorkoutStats", {}, () =>
  LoadPlanner.invalidate().pipe(Effect.as(Component.noop)),
);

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
  init: () => ({ selected: null, busy: false, imported: false, error: "" }),
  update: {
    Picked: ($, { id }) => $.evolve({ selected: id, imported: false, error: "" }),
    ImportPicked: ($, { id, name }) => $.model.busy || $.model.selected !== id
      ? $.model
      : $.evolve({ busy: true, imported: false, error: "" }).run(
          ImportWorkoutAsset.make({ id, name }).pipe(Command.match({
            onSuccess: () => Message.Imported(),
            onFailure: (error) => Message.Failed({ error }),
          })),
        ),
    Imported: ($) => $.evolve({ selected: null, busy: false, imported: true, error: "" })
      .run(refreshWorkouts.make({})),
    Failed: ($, { error }) => $.evolve({ busy: false, error }),
  },
  view: (h, model) => {
    const result = h.queries.library;
    const assets = AsyncResult.isSuccess(result)
      ? result.value.items.filter(({ name }) => archiveKind(name) !== undefined)
        .map(({ id, name, mimeType }) => ({ id, name, mimeType }))
      : [];
    const selected = assets.find(({ id }) => id === model.selected);
    return h.div.class("grid gap-1").children(
      h.div.class("flex flex-wrap items-center gap-2").children(
        AssetInput(h, {
          props: {
            label: "Workout import source",
            value: selected?.id,
            assets: assets.length ? assets : undefined,
            disabled: model.busy,
            uploadTrigger: "button",
            uploader: {
              accept: ".zip,application/zip",
              processingLabel: "Importing workouts…",
              messages: {
                en: {
                  upload: "Import Apple Health",
                  dialogTitle: "Import Apple Health",
                  libraryDialogTitle: "Import Apple Health",
                  dialogDescription: "Import workouts from a ZIP without saving it to Assets.",
                  libraryDialogDescription: "Import workouts from a ZIP without saving it to Assets.",
                  uploadError: "Could not import workouts. Try again.",
                  publishError: "Could not import workouts. Try again.",
                },
              },
            },
          },
          onEmit: (event) => event._tag === "Published"
            ? Message.Imported()
            : Message.Picked({ id: event.ids[0] ?? null }),
        }),
        selected && Button(h, {
          onPress: Message.ImportPicked({ id: selected.id, name: selected.name }),
          props: { disabled: model.busy },
        }).children(model.busy ? "Importing…" : "Import selected asset"),
      ),
      AsyncResult.isSuccess(result) && !assets.length &&
        h.p.class("text-xs text-muted-foreground").children("No workout ZIP or JSON files in Assets."),
      model.imported && h.p.attr("role", "status").children("Workouts imported."),
      model.error && h.p.attr("role", "alert").children(model.error),
    );
  },
});
