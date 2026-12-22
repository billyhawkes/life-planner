import { expect, it } from "@effect/vitest";
import type { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { RichTextDescription } from "./rich-text-description";

const richTextMount = Mount.makeStream(
  "RichTextEditor.editor", {},
  (): Stream.Stream<{ _tag: "Changed"; value: RichTextDocument }> => Stream.empty,
);

it.effect("keeps the opening list item while the parent catches up with its Markdown", () =>
  Effect.gen(function* () {
    const props = { name: "description", label: "Description", placeholder: "Add a description", value: "1\\.", disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    const field = Locator.attr("name", "description");
    const document = {
      type: "doc",
      content: [{ type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }],
    };

    yield* play.mounted(richTextMount, { _tag: "Changed", value: document });
    yield* play.expect(field).toHaveValue("1. ");
    expect(play.root.emitted).toEqual([{ _tag: "Changed", value: "1. " }]);

    play.root.setProps({ ...props, value: "1. " });
    yield* play.expect(field).toHaveValue("1. ");
    expect(play.root.model()?.document).toEqual(document);

    play.root.setProps({ ...props, value: "Changed elsewhere" });
    yield* play.expect(field).toHaveValue("Changed elsewhere");
  }).pipe(Effect.provide(TestHost.layer())),
);
