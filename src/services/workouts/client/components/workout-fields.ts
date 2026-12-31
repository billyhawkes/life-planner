import type { Editor } from "@/lib/editor";
import { workoutActivity, workoutActivityChoices } from "@/services/workouts/activities";
import { field, select, type FieldSpec } from "@/components/editor/fields";

export const workoutFields = (editor: Editor, notes: FieldSpec): FieldSpec[] => {
  const activityType = editor.fields.activityType ?? "";
  return [
    select("activityType", "Activity", workoutActivityChoices(
      activityType ? [activityType] : [],
    ).map(({ value, label }) => [
      activityType && value === workoutActivity(activityType).value ? activityType : label,
      label,
    ])),
    field("startDate", "Start", "datetime"),
    select("status", "Status", [
      ["planned", "Planned"],
      ["completed", "Completed"],
    ]),
    field("minutes", "Duration (minutes)", "number"),
    field("seconds", "Additional seconds", "number"),
    field("distance", "Distance (km)", "number"),
    select("indoor", "Location", [
      ["false", "Outdoors"],
      ["true", "Indoors"],
    ]),
    notes,
  ];
};
