import { Schema } from "effect";
import { HabitDate } from "@/services/habits/schema";
import type { EditMode } from "@/services/timeline/adjustment";

export const timelineDragType = "application/x-life-planner-block";
export const TimelineEditMode = Schema.Literals(["move", "start", "end"]);
const DragFields = Schema.Tuple([
  Schema.NonEmptyString,
  TimelineEditMode,
  HabitDate,
]).annotate({ identifier: "TimelineDragFields" });
const decodeFields = Schema.decodeUnknownOption(DragFields);

export const encodeTimelineDrag = (
  id: string,
  mode: EditMode,
  day: string,
) => ({
  [timelineDragType]: `${id}:${mode}:${day}`,
});

export const decodeTimelineDrag = (value: string | undefined) =>
  decodeFields(value?.split(":"));
