import { field, select } from "@/components/editor/fields";

export const projectSettings = [
  field("icon", "Icon", "icon"),
  field("color", "Color", "color"),
  select("goalType", "Target type", [
    ["minimum", "Minimum"],
    ["maximum", "Maximum"],
  ]),
  field("goalMinutes", "Daily target (minutes)", "number"),
  field("weeklyGoalMinutes", "Weekly target (minutes)", "number"),
];
