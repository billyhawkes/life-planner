import { describe, expect, it } from "@effect/vitest";
import { adjustedTimes, timelineStep } from "./adjustment";

describe("timeline interactions", () => {
  const start = 8 * 60 * 60_000;
  const end = start + 4 * timelineStep;

  it("snaps moved blocks to the nearest 10 minutes without changing their duration", () => {
    const nextDay = 24 * 60 * 60_000;
    const target = nextDay + start + 7 * 60_000;
    expect(adjustedTimes(start, end, "move", target, nextDay)).toEqual([
      nextDay + start + 10 * 60_000,
      nextDay + end + 10 * 60_000,
    ]);
  });

  it("resizes either edge without creating an invalid range", () => {
    expect(adjustedTimes(start, end, "start", end, 0)).toEqual([
      end - timelineStep,
      end,
    ]);
    expect(adjustedTimes(start, end, "end", start, 0)).toEqual([
      start,
      start + timelineStep,
    ]);
  });
});
