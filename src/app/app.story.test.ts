import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";
import { App } from "./app";

const app = Story.make(App, {
  route: { _tag: "day", params: {}, search: {} },
  now: Date.parse("2026-08-17T12:00:00Z"),
  timeZone: "America/New_York",
}).pipe(Effect.map((story) =>
  story.keepPending("timeline").keepPending("tasks").keepPending("habits").keepPending("workouts"),
));

it.effect("keeps editor fields until the close transition finishes", () =>
  Effect.gen(function* () {
    const story = yield* app;
    const editor = { kind: "task", id: null, fields: { title: "Draft" } } as const;

    story.send({ _tag: "Edit", editor }).send({ _tag: "CloseEditor" });
    expect(story.model.editorClosing).toBe(true);
    expect(story.model.editor).toEqual(editor);

    story.send({ _tag: "EditorExited" });
    expect(story.model.editor).toBeNull();
  }),
);

it.effect("keeps confirmation content during exit without closing the editor on cancel", () =>
  Effect.gen(function* () {
    const story = yield* app;
    const target = { kind: "project", id: "project" } as const;
    const editor = { ...target, fields: { name: "Reading" } };

    story
      .send({ _tag: "Edit", editor })
      .send({ _tag: "DeleteRequested", target })
      .send({ _tag: "CloseConfirmation" });
    expect(story.model.confirmationClosing).toBe(true);
    expect(story.model.deleteTarget).toEqual(target);

    story.send({ _tag: "ConfirmationExited" });
    expect(story.model.deleteTarget).toBeNull();
    expect(story.model.editorClosing).toBe(false);
    expect(story.model.editor).toEqual(editor);
  }),
);
