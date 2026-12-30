import { Route } from "effect/ui";
import { navigationPaths } from "../paths";
import { TaskIdParams } from "@/services/tasks/schema";

export const TasksRoute = Route.make(navigationPaths.tasks);
export const TaskRoute = Route.make(navigationPaths.task, { params: TaskIdParams.fields });
