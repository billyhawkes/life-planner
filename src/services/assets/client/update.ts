import { Command, Router } from "effect/ui";
import { PlannerRoute } from "@/router";
import type { PlannerUpdates } from "@/planner-model";

export const assetUpdates = {
  CloseAssetUpload: ($) =>
    $.model.route._tag === "assets"
      ? $.run(Router.replace(PlannerRoute, PlannerRoute.assets()).pipe(Command.asNoop))
      : $.model,
} satisfies PlannerUpdates;
