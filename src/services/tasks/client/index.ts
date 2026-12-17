import { Effect, Layer } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";

export class TaskQuery extends UiHttpApi.QueryService<TaskQuery>()("TaskQuery", {
  api: LifePlannerApi,
  client: LifePlannerApiClient,
  group: "tasks",
  endpoint: "listTasks",
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {}

export const RetryTasks = Command.make(
  "RetryTasks",
  { args: {} },
  () => TaskQuery.invalidate().pipe(Effect.as(Component.noop)),
);

const taskEndpoint = { api: LifePlannerApi, client: LifePlannerApiClient, group: "tasks" } as const;
const invalidates = () => [TaskQuery];

export class CreateTask extends UiHttpApi.CommandService<CreateTask>()("CreateTask", {
  ...taskEndpoint, endpoint: "createTask", invalidates,
}) {}

export class UpdateTask extends UiHttpApi.CommandService<UpdateTask>()("UpdateTask", {
  ...taskEndpoint, endpoint: "updateTask", invalidates,
  optimistic: ({ params: { id }, payload: { completed, date } }) => {
    if (completed === undefined && date === undefined) return [];
    return [
      TaskQuery.patch({}, (tasks) =>
        tasks.map((task) => task.id === id
          ? { ...task, completed: completed ?? task.completed, date: date === undefined ? task.date : date }
          : task),
      ),
    ];
  },
}) {}

export class DeleteTask extends UiHttpApi.CommandService<DeleteTask>()("DeleteTask", {
  ...taskEndpoint, endpoint: "deleteTask", invalidates,
}) {}

export const taskClientLayer = Layer.mergeAll(TaskQuery.layer, CreateTask.layer, UpdateTask.layer, DeleteTask.layer);
