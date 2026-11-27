import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  OpenApi,
} from "effect/http-api";
import { PlannerFilters, PlannerSnapshot } from "./schema";

export const PlannerApiGroup = HttpApiGroup.make("planner").add(
  HttpApiEndpoint.get("snapshot", "/api/planner", {
    query: PlannerFilters,
    success: PlannerSnapshot,
    error: HttpApiError.InternalServerError,
  }).annotate(OpenApi.Exclude, true),
);
