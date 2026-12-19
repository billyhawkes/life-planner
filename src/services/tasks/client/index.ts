import { Effect, Layer } from "effect";
import { Command, Component, UiHttpApi } from "effect/ui";
import { LifePlannerApi } from "@/api";
import { LifePlannerApiClient } from "@/api-client";
import { TimelineQuery } from "@/services/timeline/client";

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
  optimistic: ({ params: { id }, payload }) => [
    TaskQuery.patch({}, (tasks) =>
      tasks.map((task) => {
        if (task.id !== id) return task;
        const status = payload.status ?? task.status;
        return {
          ...task,
          title: payload.title ?? task.title,
          notes: payload.notes ?? task.notes,
          status,
          type: payload.type === undefined ? task.type : payload.type,
          date: payload.date === undefined || (status === "done" && payload.date === null) ? task.date : payload.date,
          projectId: payload.projectId === undefined ? task.projectId : payload.projectId,
        };
      }),
    ),
  ],
}) {}

export class DeleteTask extends UiHttpApi.CommandService<DeleteTask>()("DeleteTask", {
  ...taskEndpoint, endpoint: "deleteTask", invalidates: () => [TaskQuery, TimelineQuery],
}) {}

export const taskClientLayer = Layer.mergeAll(TaskQuery.layer, CreateTask.layer, UpdateTask.layer, DeleteTask.layer);
