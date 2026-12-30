import { describe, expect, it } from "@effect/vitest";
import { readOptions, weekStart } from "./helpers";

describe("workout view options", () => {
  const today = "2026-08-19";
  it("normalizes selected weeks to Monday, including across year boundaries", () => {
    expect(weekStart("2026-01-01", today)).toBe("2025-12-29");
    expect(weekStart("2026-01-04", today)).toBe("2025-12-29");
    expect(weekStart("2026-01-05", today)).toBe("2026-01-05");
    expect(weekStart("2026-02-30", today)).toBe("2026-08-17");
    expect(weekStart("invalid", today)).toBe("2026-08-17");
    const options = readOptions({ view: "week", week: "2026-01-01" }, today);
    expect(options.week).toBe("2025-12-29");
  });
  it("accepts the Menu page", () => {
    expect(readOptions({ view: "menu" }, today).view).toBe("menu");
  });
  it("normalizes untrusted view options", () => {
    expect(
      readOptions({ view: "unknown", month: "2026-99" }, "2026-08-19"),
    ).toMatchObject({ view: "today", month: "2026-08" });
  });
});
