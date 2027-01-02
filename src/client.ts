import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { LifePlannerApiClient } from "@/api-client";
import { RenamePlannerAsset } from "@/services/assets/client";
import { budgetClientLayer, BudgetIntakeLive } from "@/services/budgets/client";
import { habitClientLayer } from "@/services/habits/client";
import { taskClientLayer } from "@/services/tasks/client";
import { noteClientLayer } from "@/services/notes/client";
import { projectClientLayer } from "@/services/projects/client";
import { timelineClientLayer } from "@/services/timeline/client";
import { workoutClientLayer } from "@/services/workouts/client";
import { healthArchiveUpload, ImportWorkoutAsset } from "@/services/workouts/client/import-form";

export const PlannerServices = Layer.mergeAll(
  taskClientLayer,
  noteClientLayer,
  habitClientLayer,
  projectClientLayer,
  timelineClientLayer,
  workoutClientLayer,
  budgetClientLayer,
);

export const browserServices = (baseUrl: string) =>
  Layer.mergeAll(
    PlannerServices,
    RenamePlannerAsset.layer,
    assetLibraryLayer,
    healthArchiveUpload,
    ImportWorkoutAsset.live,
    BudgetIntakeLive,
  ).pipe(
    Layer.provide(AssetsClient.layer({ baseUrl })),
    Layer.provide(LifePlannerApiClient.live),
    Layer.provide(FetchHttpClient.layer),
  );
