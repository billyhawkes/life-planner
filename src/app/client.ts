import { Layer } from "effect";
import { PlannerHttp } from "@/lib/api-client";
import { MutatePlanner } from "./commands";
import { LoadPlanner } from "./queries";

export const PlannerClientLive = Layer.merge(
  LoadPlanner.live,
  MutatePlanner.live,
).pipe(Layer.provide(PlannerHttp.live));
