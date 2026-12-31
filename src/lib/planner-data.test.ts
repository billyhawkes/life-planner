import { workoutScheduleFor, workoutStatsFor } from "@/services/workouts/client/queries";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { PlannerDay, PlannerMonth, plannerDate } from "@/lib/planner-date";
import { PlannerRoute } from "@/router";
import { habitScheduleFor } from "./planner-data";

const today = "2026-08-19";

describe("planner query filters", () => {
  it("keeps display-only stats changes out of the query key", () => {
    expect(
      workoutStatsFor(
        PlannerRoute.workouts({ search: { metric: "distance" } }),
        today,
      ),
    ).toEqual(workoutStatsFor(PlannerRoute.workouts(), today));
    expect(
      workoutStatsFor(
        PlannerRoute.workouts({ search: { activity: "cycling", range: "90" } }),
        today,
      ),
    ).toMatchObject({ activity: "cycling", range: "90" });
  });

  it("normalizes every day in a selected week to the same query key", () => {
    expect(
      workoutScheduleFor(PlannerRoute.week({ search: { week: today } }), today),
    ).toEqual(workoutScheduleFor(PlannerRoute.week(), today));
    expect(workoutScheduleFor(PlannerRoute.week(), today)?.week).toBe("2026-08-17");
  });

  it("defaults to the planner timezone across UTC day and month boundaries", () => {
    const date = plannerDate(
      Date.parse("2026-09-01T01:00:00Z"),
      "America/New_York",
    );
    expect(workoutScheduleFor(PlannerRoute.day(), date)?.day).toBe("2026-08-31");
    expect(workoutScheduleFor(PlannerRoute.calendar(), date)?.month).toBe(
      "2026-08",
    );
  });

  it("loads habits for all six calendar weeks, including adjacent months", () => {
    const route = PlannerRoute.calendar({ search: { month: "2026-08" } });
    expect(habitScheduleFor(route, today)).toEqual({ after: "2026-07-27", before: "2026-09-07" });
  });

  it("validates calendar dates and months before using them in query keys", () => {
    const isDay = Schema.is(PlannerDay);
    const isMonth = Schema.is(PlannerMonth);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("0000-01-01")).toBe(false);
    expect(isMonth("2026-12")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
  });
});
