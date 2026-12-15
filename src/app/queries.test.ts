import { describe, expect, it } from "@effect/vitest";
import { plannerDate } from "@/lib/planner-date";
import { PlannerRoute } from "@/router";
import { queryFiltersFor } from "./queries";

const today = "2026-08-19";

describe("planner query filters", () => {
  it("keeps display-only stats changes out of the query key", () => {
    expect(
      queryFiltersFor(
        PlannerRoute.workouts({ search: { metric: "distance" } }),
        today,
      ),
    ).toEqual(queryFiltersFor(PlannerRoute.workouts(), today));
    expect(
      queryFiltersFor(
        PlannerRoute.workouts({ search: { activity: "cycling", range: "90" } }),
        today,
      ),
    ).toMatchObject({ activity: "cycling", range: "90" });
  });

  it("normalizes every day in a selected week to the same query key", () => {
    expect(
      queryFiltersFor(PlannerRoute.week({ search: { week: today } }), today),
    ).toEqual(queryFiltersFor(PlannerRoute.week(), today));
    expect(queryFiltersFor(PlannerRoute.week(), today).week).toBe("2026-08-17");
  });

  it("defaults to the planner timezone across UTC day and month boundaries", () => {
    const date = plannerDate(
      Date.parse("2026-09-01T01:00:00Z"),
      "America/New_York",
    );
    expect(queryFiltersFor(PlannerRoute.day(), date).day).toBe("2026-08-31");
    expect(queryFiltersFor(PlannerRoute.calendar(), date).month).toBe(
      "2026-08",
    );
  });
});
