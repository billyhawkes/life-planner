import { HttpApi, OpenApi } from "effect/http-api";

import { WorkoutsApiGroup } from "@/services/workouts/api.group";
import { HabitsApiGroup } from "@/services/habits/api.group";
import { ProjectsApiGroup } from "@/services/projects/api.group";
import { TimelineApiGroup } from "@/services/timeline/api.group";
import { TasksApiGroup } from "@/services/tasks/api.group";
import { NotesApiGroup } from "@/services/notes/api.group";
import { BudgetsApiGroup } from "@/services/budgets/api.group";

export const LifePlannerApi = HttpApi.make("LifePlannerApi")
  .annotateMerge(
    OpenApi.annotations({
      title: "Life Planner API",
      version: "1.0.0",
      description: "Manage projects, tasks, notes, habits and workouts, and track time spent on projects and tasks.",
    }),
  )
  .add(WorkoutsApiGroup)
  .add(HabitsApiGroup)
  .add(ProjectsApiGroup)
  .add(TasksApiGroup)
  .add(NotesApiGroup)
  .add(BudgetsApiGroup)
  .add(TimelineApiGroup);
