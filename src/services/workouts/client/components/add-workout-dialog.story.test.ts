import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";
import { AddWorkoutDialog } from "./add-workout-dialog";

it.effect("blocks dismissal during import and closes with the workout editor", () =>
  Effect.gen(function* () {
    const story = yield* Story.make(AddWorkoutDialog, { busy: false, closing: false });
    story
      .send({ _tag: "OpenImport" })
      .send({ _tag: "BusyChanged", busy: true })
      .send({ _tag: "CloseImport" });
    expect(story.model.status).toBe("open");

    story.props({ busy: false, closing: true });
    expect(story.model).toEqual({ status: "closing", busy: false });
    story.send({ _tag: "ImportExited" });
    expect(story.model.status).toBeNull();
  }),
);
