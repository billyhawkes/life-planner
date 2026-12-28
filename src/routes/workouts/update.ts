import { type PlannerUpdates } from "@/app/model";

export const workoutUpdates = {
  ToggleWorkoutImport: ($, { open }) => {
    const expectedStatus = open ? null : "open";
    return $.model.workoutImportBusy || $.model.editorClosing || $.model.workoutImport !== expectedStatus
      ? $.model
      : $.evolve({ workoutImport: open ? "open" : "closing" });
  },
  WorkoutImportBusy: ($, { busy }) => $.evolve({ workoutImportBusy: busy }),
  WorkoutImportExited: ($) =>
    $.model.workoutImport === "closing" ? $.evolve({ workoutImport: null, workoutImportBusy: false }) : $.model,
} satisfies PlannerUpdates;
