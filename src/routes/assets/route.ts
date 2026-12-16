import { Schema } from "effect";
import { Route } from "effect/ui";

// Full navigation keeps private Assets state outside the planner DevTools tree.
export const assetsPath = "/assets";
export const AssetsRoute = Route.make(assetsPath, {
  search: { upload: Schema.optionalKey(Schema.Literal("1")) },
});
export const isAssetsPath = (pathname: string) =>
  pathname.replace(/\/$/, "") === assetsPath;
