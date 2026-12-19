import { Route } from "effect/ui";
import { TaskIdParams } from "@/services/tasks/schema";

export const TasksRoute = Route.make("/tasks");
export const TaskRoute = Route.make("/tasks/:id/edit", { params: TaskIdParams.fields });
