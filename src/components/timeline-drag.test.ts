import { describe, expect, it } from "@effect/vitest";
import {
  decodeTimelineDrag,
  encodeTimelineDrag,
  timelineDragType,
} from "./timeline-drag";

describe("timeline drag payload", () => {
  it("round-trips a block and rejects malformed payloads", () => {
    expect(
      decodeTimelineDrag(
        encodeTimelineDrag("block", "move", "2026-08-17")[timelineDragType],
      ),
    ).toMatchObject({ _tag: "Some", value: ["block", "move", "2026-08-17"] });
    for (const value of [
      undefined,
      "block:fly:2026-08-17",
      ":move:2026-08-17",
      "block:move:2026-02-30",
      "block:move:2026-08-17:extra",
    ]) {
      expect(decodeTimelineDrag(value)._tag).toBe("None");
    }
  });
});
