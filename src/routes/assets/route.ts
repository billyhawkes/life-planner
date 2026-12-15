// Full navigation keeps private Assets state outside the planner DevTools tree.
export const assetsPath = "/assets";
export const isAssetsPath = (pathname: string) =>
  pathname.replace(/\/$/, "") === assetsPath;
