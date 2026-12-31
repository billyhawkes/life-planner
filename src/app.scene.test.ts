import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { TrackTimelinePointer } from "@/services/timeline/client/components/timeline-pointer";
import { TrackRecordDrag } from "@/components/record-dnd";
import { App } from "./app";
import { RetryTimeline } from "@/services/timeline/client";
import { ApplyTheme } from "@/lib/theme";

it.effect("retries only the failed timeline query for the page being viewed", () =>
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
    const alert = HtmlLocator.role("alert");

    scene
      .expectMount(ApplyTheme({ theme: "system" }))
      .loaded("tasks", [])
      .loaded("habits", [])
      .loaded("workouts", [])
      .loadFailed("timeline", new HttpApiError.InternalServerError())
      .expect(alert)
      .toHaveText("Could not load the timeline.")
      .click(HtmlLocator.role("button", { name: "Try again" }))
      .expectExact(RetryTimeline.make({ scope: "all" }))
      .resolve(RetryTimeline, Component.noop)
      .loaded("timeline", {
        projects: [],
        blocks: [],
      })
      .expectMount(TrackTimelinePointer({ timeZone }))
      .expectMount(TrackRecordDrag({ disabled: false, pending: [] }))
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

it.effect("keeps the inbox usable while dashboard projects fail and retry", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(App, {
      route: { _tag: "dashboard", params: {}, search: {} },
      now: Date.parse("2026-08-17T12:00:00Z"),
      timeZone: "America/New_York",
    });
    const task = HtmlLocator.role("combobox", { name: "Status for Send notes" });
    const alert = HtmlLocator.role("alert");
    const inboxLoading = Locator.text("Loading tasks…", { exact: true });
    const projectsLoading = Locator.text("Loading projects…", { exact: true });
    const panelIcon = (name: string) =>
      Locator.inside(HtmlLocator.role("heading", { name }), Locator.tag("svg"));

    scene
      .expectMount(ApplyTheme({ theme: "system" }))
      .expect(panelIcon("Inbox"))
      .toHaveAttribute("aria-hidden", "true")
      .expect(panelIcon("Projects"))
      .toHaveAttribute("aria-hidden", "true")
      .expect(inboxLoading)
      .toExist()
      .expect(projectsLoading)
      .toExist()
      .loaded("tasks", [{ id: "notes", title: "Send notes", status: "todo", type: null, date: null, notes: "", projectId: null }])
      .loaded("notes", [])
      .expect(inboxLoading)
      .toBeAbsent()
      .expect(projectsLoading)
      .toExist()
      .expect(task)
      .toExist()
      .loadFailed("timeline", new HttpApiError.InternalServerError())
      .expect(projectsLoading)
      .toBeAbsent()
      .expect(alert)
      .toHaveText("Could not load the timeline.")
      .expect(task)
      .toBeDisabled(false)
      .click(HtmlLocator.role("button", { name: "Try again" }))
      .expectExact(RetryTimeline.make({ scope: "all" }))
      .resolve(RetryTimeline, Component.noop)
      .loaded("timeline", { projects: [], blocks: [] })
      .expect(panelIcon("Inbox"))
      .toHaveAttribute("aria-hidden", "true")
      .expect(panelIcon("Projects"))
      .toHaveAttribute("aria-hidden", "true")
      .expect(alert)
      .toBeAbsent()
      .expect(task)
      .toBeDisabled(false);
  }),
);
