export const timelineStepMinutes = 10;
export const timelineStep = timelineStepMinutes * 60_000;
export type EditMode = "move" | "start" | "end";

export const adjustedTimes = (
  start: number,
  end: number,
  mode: EditMode,
  target: number,
  origin: number,
) => {
  const snapped =
    origin + Math.round((target - origin) / timelineStep) * timelineStep;
  if (mode === "start")
    return [Math.min(snapped, end - timelineStep), end] as const;
  if (mode === "end")
    return [start, Math.max(snapped, start + timelineStep)] as const;
  return [snapped, snapped + end - start] as const;
};
