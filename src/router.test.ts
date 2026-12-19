import { describe, expect, it } from "@effect/vitest";
import { dayLinks, PlannerNavigation, PlannerRoute, plannerPaths, weekLinks } from "./router";

describe("planner navigation", () => {
  it("ignores unrelated or invalid search fields without rejecting the page", () => {
    expect(
      PlannerRoute.parse("/workouts?day=2026-08-19&range=invalid&metric=distance"),
    ).toMatchObject({
      _tag: "Some",
      value: { _tag: "workouts", search: { metric: "distance" } },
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
      PlannerRoute.notes.href(),
      "/notes/:id",
      PlannerRoute.tasks.href(),
      "/tasks/:id/edit",
      PlannerRoute.workouts.href(),
      PlannerRoute.budgets.href(),
      PlannerRoute.budgetImport.href(),
      PlannerRoute.projects.href(),
      "/projects/:id",
    ]);
  });

  it("round-trips project links", () => {
    const project = PlannerRoute.project({ params: { id: "focus" } });
    expect(PlannerRoute.print(project)).toBe("/projects/focus");
    expect(PlannerRoute.parse("/projects/focus")).toMatchObject({ value: project });
  });

  it("renders Assets in the planner shell without intercepting navigation to it", () => {
    expect(PlannerRoute.parse("/assets")).toMatchObject({ value: { _tag: "assets" } });
    expect(PlannerNavigation.parse("/assets")).toMatchObject({ _tag: "None" });
    expect(plannerPaths).not.toContain("/assets");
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
