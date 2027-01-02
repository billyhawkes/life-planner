import { expect, it } from "@effect/vitest";
import { descriptionPreview, emptyDescription } from "@/lib/description";
import type { RichTextDocument } from "@krak-stack/registry/rich-text/schema";
import { Effect, Layer, Stream } from "effect";
import { Mount, Query } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { RichTextDescription } from "./rich-text-description";
import { searchReferences } from "./editor/reference-search";
import { NoteQuery } from "@/services/notes/client";
import { ProjectQuery } from "@/services/projects/client";
import { TaskQuery } from "@/services/tasks/client";

const testLayer = Layer.mergeAll(
  Query.layer(),
  NoteQuery.toLayer(Effect.succeed(() => Effect.succeed([
    { id: "1", name: "Budget", description: emptyDescription },
    { id: "2", name: "Other", description: emptyDescription },
  ]))),
  ProjectQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
  TaskQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
);

it.effect("filters inline references by the active query", () =>
  Effect.gen(function* () {
    expect(yield* searchReferences("BUD")).toEqual([{ kind: "note", id: "1", label: "Budget" }]);
    expect(yield* searchReferences("missing")).toEqual([]);
  }).pipe(Effect.provide(testLayer)),
);

const richTextMount = Mount.makeStream(
  "RichTextEditor.editor", {},
  (): Stream.Stream<{ _tag: "Changed"; value: RichTextDocument }> => Stream.empty,
);

it.effect("round-trips inline references and punctuation through stored JSON", () =>
  Effect.gen(function* () {
    const props = { name: "description", label: "Description", placeholder: "", value: "", disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    const refs = ["task", "note", "project"].map((kind) => ({
      type: "plannerReference", attrs: { kind, id: "id-1", label: `Read [${kind}] | 50% 📝` },
    }));
    const value = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, ...refs] }] };
    yield* play.mounted(richTextMount, { _tag: "Changed", value });
    const stored = play.root.model()!.value;
    expect(stored).toBe(JSON.stringify(value));
    expect(descriptionPreview(stored)).toBe("See " + refs.map((ref) => ref.attrs.label).join(""));
    const reopened = yield* HtmlPlay.make(RichTextDescription, { ...props, value: stored });
    expect(reopened.root.model()?.document).toEqual(value);
  }).pipe(Effect.provide(TestHost.layer())),
);

it.effect("preserves literal punctuation and code when reopening a document", () =>
  Effect.gen(function* () {
    const props = { name: "notes", label: "Notes", placeholder: "", value: "", disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    expect(play.root.model()?.value).toBe(emptyDescription);
    const value = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "# Literal -&gt; **text**" }] },
      { type: "codeBlock", content: [{ type: "text", text: "```" }] },
    ] };
    yield* play.mounted(richTextMount, { _tag: "Changed", value });
    const stored = play.root.model()!.value;
    expect(descriptionPreview(stored)).toBe("# Literal -&gt; **text**\n```");
    const reopened = yield* HtmlPlay.make(RichTextDescription, { ...props, value: stored });
    expect(reopened.root.model()?.document).toEqual(value);
  }).pipe(Effect.provide(TestHost.layer())),
);

it.effect("does not replace the editor document when the parent echoes both updates from starting a list", () =>
  Effect.gen(function* () {
    const props = { name: "description", label: "Description", placeholder: "Add a description", value: emptyDescription, disabled: false };
    const play = yield* HtmlPlay.make(RichTextDescription, props);
    const field = Locator.attr("name", "description");
    const initialDocument = play.root.model()?.document;

    const paragraph = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "1. " }] }] };
    const ordered = { type: "doc", content: [{ type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] };
    yield* play.mounted(richTextMount, { _tag: "Changed", value: paragraph });
    yield* play.mounted(richTextMount, { _tag: "Changed", value: ordered });
    const literal = JSON.stringify(paragraph);
    const list = JSON.stringify(ordered);
    yield* play.expect(field).toHaveValue(list);
    expect(play.root.emitted).toEqual([
      { _tag: "Changed", value: literal },
      { _tag: "Changed", value: list },
    ]);

    play.root.setProps({ ...props, value: literal });
    yield* play.expect(field).toHaveValue(list);
    expect(play.root.model()?.document).toEqual(initialDocument);
    play.root.setProps({ ...props, value: list });
    yield* play.expect(field).toHaveValue(list);
    expect(play.root.model()?.document).toEqual(initialDocument);

    play.root.setProps({ ...props, value: literal });
    yield* play.expect(field).toHaveValue(literal);
    expect(play.root.model()?.document).not.toEqual(initialDocument);
  }).pipe(Effect.provide(TestHost.layer())),
);
