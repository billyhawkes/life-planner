import { Schema } from "effect";

export const Status = Schema.Literals(["todo", "in-progress", "done"])
  .annotate({ identifier: "PlannerStatus" });

export const statusLabels = { todo: "To do", "in-progress": "In progress", done: "Done" };
