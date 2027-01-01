import { expect, it } from "@effect/vitest";
import type { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { descriptionPreview, RichTextDescription } from "./rich-text-description";

it("shows decoded text in record previews while preserving literal code and unsupported source", () => {
  expect(descriptionPreview("**A &amp; B** &#39;hi&#39; \\*")).toBe("A & B 'hi' *");
  expect(descriptionPreview("`&amp;`")).toBe("&amp;");
  expect(descriptionPreview("![photo](image.png)")).toBe("![photo](image.png)");
});

it("shows arrows in record descriptions, including legacy and source-only Markdown", () => {
  expect(descriptionPreview("A -&gt; B -&amp;gt; C")).toBe("A -> B -> C");
  expect(descriptionPreview("A -&gt; B\n\n![photo](image.png)")).toBe("A -> B\n\n![photo](image.png)");
  expect(descriptionPreview("`-&gt;`")).toBe("-&gt;");
  expect(descriptionPreview("```\n-&gt;\n```")).toBe("-&gt;");
});

const richTextMount = Mount.makeStream(
  "RichTextEditor.editor", {},
  (): Stream.Stream<{ _tag: "Changed"; value: RichTextDocument }> => Stream.empty,
);

it.effect("round-trips inline references and punctuation through stored Markdown", () =>
  Effect.gen(function* () {
    const props = { name: "description", label: "Description", placeholder: "", value: "", disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    const refs = ["task", "note", "project"].map((kind) => ({
      type: "plannerReference", attrs: { kind, id: "id-1", label: `Read [${kind}] | 50% 📝` },
    }));
    const value = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, ...refs] }] };
    yield* play.mounted(richTextMount, { _tag: "Changed", value });
    const stored = play.root.model()!.value;
    expect(descriptionPreview(stored)).toBe("See " + refs.map((ref) => ref.attrs.label).join(""));
    const reopened = yield* HtmlPlay.make(RichTextDescription, { ...props, value: stored });
    expect(reopened.root.model()?.document).toEqual(value);
    expect(descriptionPreview("Broken [[task:id|%zz]]")).toBe("Broken [[task:id|%zz]]");
  }).pipe(Effect.provide(TestHost.layer())),
);

it.effect("does not replace the editor document when the parent echoes both updates from starting a list", () =>
  Effect.gen(function* () {
    const props = { name: "description", label: "Description", placeholder: "Add a description", value: "1\\.", disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    const field = Locator.attr("name", "description");
    const initialDocument = play.root.model()?.document;

    yield* play.mounted(richTextMount, {
      _tag: "Changed",
      value: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "1. " }] }] },
    });
    yield* play.mounted(richTextMount, {
      _tag: "Changed",
      value: { type: "doc", content: [{ type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] },
    });
    yield* play.expect(field).toHaveValue("1. ");
    expect(play.root.emitted).toEqual([
      { _tag: "Changed", value: "1\\. " },
      { _tag: "Changed", value: "1. " },
    ]);

    play.root.setProps({ ...props, value: "1\\. " });
    yield* play.expect(field).toHaveValue("1. ");
    expect(play.root.model()?.document).toEqual(initialDocument);
    play.root.setProps({ ...props, value: "1. " });
    yield* play.expect(field).toHaveValue("1. ");
    expect(play.root.model()?.document).toEqual(initialDocument);

    play.root.setProps({ ...props, value: "Changed elsewhere" });
    yield* play.expect(field).toHaveValue("Changed elsewhere");
    expect(play.root.model()?.document).not.toEqual(initialDocument);
  }).pipe(Effect.provide(TestHost.layer())),
);
