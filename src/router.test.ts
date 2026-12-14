import { describe, expect, it } from "@effect/vitest";
import { dayLinks, PlannerRoute, plannerPaths, weekLinks } from "./router";

describe("planner navigation", () => {
  it("ignores unrelated or invalid search fields without rejecting the page", () => {
    expect(
      PlannerRoute.parse("/stats?day=2026-08-19&range=invalid&metric=distance"),
    ).toMatchObject({
      _tag: "Some",
      value: { _tag: "stats", search: { metric: "distance" } },
    });
    expect(PlannerRoute.parse("/day?day=2026-02-30")).toMatchObject({
      _tag: "Some",
      value: { _tag: "day", search: {} },
    });
  });

  it("registers the same paths that the browser produces", () => {
    expect(plannerPaths).toEqual([
      PlannerRoute.dashboard.href(),
      PlannerRoute.day.href(),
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

  it("steps across month boundaries without dropping day filters", () => {
    const { earlier, later } = dayLinks("2026-09-01", { search: "Focus" });
    expect(PlannerRoute.parse(earlier)).toMatchObject({
      value: { _tag: "day", search: { day: "2026-08-31", search: "Focus" } },
    });
    expect(PlannerRoute.parse(later)).toMatchObject({
      value: { _tag: "day", search: { day: "2026-09-02", search: "Focus" } },
    });
  });
});
