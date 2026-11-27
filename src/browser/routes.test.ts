import { describe, expect, it } from "@effect/vitest";
import { PlannerRoute, queryFiltersFor } from "./routes";

describe("planner query filters", () => {
  it("keeps the Stats query stable when only display or schedule filters change", () => {
    const original = queryFiltersFor(PlannerRoute.stats());
    const changed = queryFiltersFor(
      PlannerRoute.stats({
        search: {
          metric: "distance",
          day: "2026-08-17",
          week: "2026-08-17",
          month: "2026-08",
          search: "notes",
        },
      }),
    );
    expect(changed).toEqual(original);
    expect(
      queryFiltersFor(
        PlannerRoute.stats({
          search: { activity: "cycling", range: "90" },
        }),
      ),
    ).toMatchObject({ activity: "cycling", range: "90" });
  });

  it("keys the Week query by the week, not a specific day in that week", () => {
    const monday = queryFiltersFor(
      PlannerRoute.week({ search: { week: "2026-08-17" } }),
    );
    const wednesday = queryFiltersFor(
      PlannerRoute.week({
        search: { week: "2026-08-19", day: "2026-08-19", activity: "cycling" },
      }),
    );
    expect(wednesday).toEqual(monday);
    expect(monday.week).toBe("2026-08-17");
  });
});
