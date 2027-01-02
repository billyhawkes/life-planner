import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { RetryTasks } from "@/services/tasks/client";
import { RetryProjects } from "@/services/projects/client";
import { ProjectsView } from "@/services/projects/client/components/projects";
import { TasksView } from "@/services/tasks/client/components/view";

const retry = HtmlLocator.role("button", { name: "Try again" });

it.effect("retries tasks independently of project data", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(TasksView, {});
    scene.loaded("timeline", { projects: [], blocks: [] })
      .loadFailed("tasks", new HttpApiError.InternalServerError())
      .click(retry)
      .expectExact(RetryTasks.make({}))
      .resolve(RetryTasks, Component.noop);
  }),
);

it.effect("retries the project list independently of the timeline", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(ProjectsView, {});
    scene.loaded("tasks", [])
      .loadFailed("projects", new HttpApiError.InternalServerError())
      .click(retry)
      .expectExact(RetryProjects.make({}))
      .resolve(RetryProjects, Component.noop);
  }),
);
