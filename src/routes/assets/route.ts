import { Route } from "effect/ui";

// Full navigation keeps private Assets state outside the planner DevTools tree.
export const assetsPath = "/assets";
export const AssetsRoute = Route.make(assetsPath);
export const isAssetsPath = (pathname: string) =>
  pathname.replace(/\/$/, "") === assetsPath;
