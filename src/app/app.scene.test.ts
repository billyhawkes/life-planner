import { it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { TrackTimelinePointer } from "@/components/timeline-pointer";
import { App } from "./app";
import { queryFiltersFor, RetryPlanner } from "./queries";
import { ApplyTheme } from "./theme";

it.effect("retries the failed planner query for the page being viewed", () =>
  Effect.gen(function* () {
    const route = {
      _tag: "week",
      params: {},
      search: { week: "2026-08-19" },
    } as const;
    const timeZone = "America/New_York";
    const scene = yield* HtmlScene.make(App, {
      route,
      now: Date.parse("2026-08-17T12:00:00Z"),
      timeZone,
    });
    const filters = queryFiltersFor(route, "2026-08-17");
    const alert = HtmlLocator.role("alert");

    scene
      .expectMount(ApplyTheme({ theme: "system" }))
      .loadFailed("planner", "Could not load the planner.")
      .expect(alert)
      .toHaveText("Could not load the planner.")
      .click(HtmlLocator.role("button", { name: "Try again" }))
      .expectExact(RetryPlanner.make(filters))
      .resolve(RetryPlanner, Component.noop)
      .loaded("planner", {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [],
        blocks: [],
      })
      .expectMount(TrackTimelinePointer({ timeZone }))
      .expect(alert)
      .toBeAbsent()
      .expect(HtmlLocator.role("region", { name: "Weekly timeline columns" }))
      .toExist()
      .expect(Locator.text("09:00", { exact: true }))
      .toHaveCount(1)
      .expect(Locator.text("23:00", { exact: true }))
      .toHaveCount(1);
  }),
);
