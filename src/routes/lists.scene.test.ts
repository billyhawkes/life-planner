import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { RetryTasks } from "@/services/tasks/client";
import { RetryTimeline } from "@/services/timeline/client";
import { ProjectsView } from "@/services/timeline/client/components/projects";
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

it.effect("retries the project list with the running timeline scope", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(ProjectsView, {});
    scene.loadFailed("timeline", new HttpApiError.InternalServerError())
      .click(retry)
      .expectExact(RetryTimeline.make({ scope: "running" }))
      .resolve(RetryTimeline, Component.noop);
  }),
);
