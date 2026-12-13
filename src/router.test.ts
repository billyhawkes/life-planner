import { describe, expect, it } from "@effect/vitest";
import { PlannerRoute, plannerPaths, weekLinks } from "./router";

describe("planner navigation", () => {
  it("ignores unrelated or invalid search fields without rejecting the page", () => {
    expect(
      PlannerRoute.parse("/stats?day=2026-08-19&range=invalid&metric=distance"),
    ).toMatchObject({
      _tag: "Some",
      value: { _tag: "stats", search: { metric: "distance" } },
    });
    expect(PlannerRoute.parse("/today?day=2026-02-30")).toMatchObject({
      _tag: "Some",
      value: { _tag: "today", search: {} },
    });
  });

  it("registers the same paths that the browser produces", () => {
    expect(plannerPaths).toEqual([
      PlannerRoute.dashboard.href(),
      PlannerRoute.today.href(),
      PlannerRoute.week.href(),
      PlannerRoute.calendar.href(),
      PlannerRoute.stats.href(),
      PlannerRoute.menu.href(),
    ]);
  });

  it("links to the preceding and following weeks from a midweek day", () => {
    expect(weekLinks("2026-08-19")).toEqual({
      earlier: "/week?week=2026-08-10",
      later: "/week?week=2026-08-24",
    });
  });
});
