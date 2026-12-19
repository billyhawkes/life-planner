import { Layer } from "effect";
import { budgetClientLayer } from "@/services/budgets/client";
import { habitClientLayer } from "@/services/habits/client";
import { taskClientLayer } from "@/services/tasks/client";
import { noteClientLayer } from "@/services/notes/client";
import { timelineClientLayer } from "@/services/timeline/client";
import { workoutClientLayer } from "@/services/workouts/client";

export const PlannerServices = Layer.mergeAll(
  taskClientLayer,
  noteClientLayer,
  habitClientLayer,
  timelineClientLayer,
  workoutClientLayer,
  budgetClientLayer,
);
