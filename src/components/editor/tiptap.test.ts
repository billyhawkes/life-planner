import { expect, it } from "@effect/vitest";
import { Editor, getSchema } from "@tiptap/core";
import { EditorState, NodeSelection, PluginKey, TextSelection } from "@tiptap/pm/state";
import Mention from "@tiptap/extension-mention";
import StarterKit from "@tiptap/starter-kit";
import { atDescriptionStart, deleteEmptyLine, joinTitleLine, prependTitleLine } from "./extensions/description-navigation";
import { taskText } from "./extensions/task-capture";
import { canTriggerReference } from "./extensions/reference-suggestion";
import { ReferenceExtension } from "./extensions/reference";

const schema = getSchema([StarterKit, ReferenceExtension]);
const blank = schema.node("paragraph");
const paragraph = schema.node("paragraph", null, schema.text("One"));

const budget = schema.node("plannerReference", { kind: "project", id: "abc", label: "Budget" });

it("prevents a reference click from creating a node selection for the formatting toolbar", () => {
  expect(NodeSelection.isSelectable(budget)).toBe(false);
});

it("keeps reference labels in tasks captured from a paragraph or selection", () => {
  const block = schema.node("paragraph", null, [schema.text("Review "), budget, schema.text(" today")]);
  const doc = schema.node("doc", null, block);
  expect(taskText(EditorState.create({ doc }))).toBe("Review Budget today");
  expect(taskText(EditorState.create({ doc, selection: TextSelection.create(doc, 8, 9) }))).toBe("Budget");
});

it("renders saved references without activating search in the basic editor", () => {
  const plugin = new PluginKey("basicReference");
  const reference = ReferenceExtension.configure({ suggestion: { pluginKey: plugin } });
  const content = schema.node("doc", null, schema.node("paragraph", null, budget)).toJSON();
  const editor = new Editor({ element: null, extensions: [StarterKit, reference], content });
  try {
    expect(editor.getJSON()).toEqual(content);
    expect(editor.getText()).toBe("Budget");
    const state = EditorState.create({ schema: editor.schema, plugins: editor.extensionManager.plugins });
    expect(plugin.getState(state.apply(state.tr.insertText("@bud")))).toMatchObject({ active: false });
  } finally {
    editor.destroy();
  }
});

it("tracks the inline range alongside variable mentions and leaves dismissed text intact", () => {
  const plugin = new PluginKey("testReference");
  const reference = ReferenceExtension.configure({ search: () => [], suggestion: { pluginKey: plugin } });
  const editor = new Editor({ element: null, extensions: [StarterKit, Mention, reference], content: { type: "doc", content: [{ type: "paragraph" }] } });
  let state = EditorState.create({ schema: editor.schema, plugins: editor.extensionManager.plugins });
  state = state.apply(state.tr.insertText("See @bud"));
  expect(plugin.getState(state)).toMatchObject({ active: true, query: "bud", range: { from: 5, to: 9 } });
  state = state.apply(state.tr.setMeta(plugin, { exit: true }));
  expect(plugin.getState(state)).toMatchObject({ active: false });
  expect(state.doc.textContent).toBe("See @bud");
  editor.destroy();
});

it("allows @ at line and word boundaries but leaves email addresses and code alone", () => {
  const after = (block: typeof paragraph) => {
    const doc = schema.node("doc", null, block);
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, block.nodeSize - 1) });
    return canTriggerReference(state, state.selection.from);
  };
  expect(after(blank)).toBe(true);
  expect(after(schema.node("paragraph", null, schema.text("See ")))).toBe(true);
  expect(after(schema.node("paragraph", null, schema.node("hardBreak")))).toBe(true);
  expect(after(paragraph)).toBe(false);
  expect(after(schema.node("codeBlock"))).toBe(false);
  expect(after(schema.node("paragraph", null, schema.text("var ", [schema.mark("code")])))).toBe(false);
});

it("captures only selected text, flattening line breaks into a task title", () => {
  const first = schema.node("paragraph", null, schema.text("Please call"));
  const second = schema.node("paragraph", null, schema.text("Sam today"));
  const doc = schema.node("doc", null, [first, second]);
  const selection = TextSelection.create(doc, 8, first.nodeSize + 4);
  expect(taskText(EditorState.create({ doc, selection }))).toBe("call Sam");
});

it("uses the current paragraph for a collapsed caret and ignores blank lines", () => {
  const doc = schema.node("doc", null, [blank, paragraph]);
  expect(taskText(EditorState.create({ doc }))).toBe("");
  expect(taskText(EditorState.create({ doc, selection: TextSelection.create(doc, 4) }))).toBe("One");
});

it("only transfers Backspace at a collapsed cursor at the start of the whole document", () => {
  const doc = schema.node("doc", null, [schema.node("blockquote", null, paragraph), paragraph]);
  const start = EditorState.create({ doc });
  const at = (from: number, to = from) => start.apply(start.tr.setSelection(TextSelection.create(doc, from, to)));
  expect(atDescriptionStart(start)).toBe(true);
  expect(atDescriptionStart(at(2, 4))).toBe(false);
  expect(atDescriptionStart(at(3))).toBe(false);
  expect(atDescriptionStart(at(8))).toBe(false);
  expect(atDescriptionStart(EditorState.create({ schema }))).toBe(true);
  expect(deleteEmptyLine(start)).toBeUndefined();
  expect(deleteEmptyLine(EditorState.create({ schema }))).toBeUndefined();
});

it("adds a line above existing notes and reuses the empty document's paragraph", () => {
  const state = EditorState.create({ doc: schema.node("doc", null, paragraph) });
  const tr = prependTitleLine(state, "");
  expect(tr.doc.eq(schema.node("doc", null, [blank, paragraph]))).toBe(true);
  expect(tr.selection.from).toBe(1);
  const split = prependTitleLine(EditorState.create({ schema }), "One");
  expect(split.doc.eq(state.doc)).toBe(true);
  expect(joinTitleLine(EditorState.create({ doc: split.doc }), 3)?.tr.doc.eq(schema.node("doc", null, blank))).toBe(true);
});

it("joins only the first plain line that fits in the title", () => {
  const state = EditorState.create({ doc: schema.node("doc", null, paragraph) });
  const split = state.apply(prependTitleLine(state, "Two"));
  expect(joinTitleLine(split, 2)).toBeUndefined();
  const join = joinTitleLine(split, 3);
  expect(join?.text).toBe("Two");
  expect(join?.tr.doc.eq(state.doc)).toBe(true);
  const rich = schema.node("paragraph", null, [schema.text("See "), budget]);
  expect(joinTitleLine(EditorState.create({ doc: schema.node("doc", null, rich) }), 200)).toBeUndefined();
});

it("removes just the first blank line before returning to the title", () => {
  const doc = schema.node("doc", null, [blank, blank, paragraph]);
  const state = EditorState.create({ doc });
  expect(atDescriptionStart(state)).toBe(true);
  expect(deleteEmptyLine(state)?.doc.toJSON()).toEqual(schema.node("doc", null, [blank, paragraph]).toJSON());
  const selection = TextSelection.create(doc, 1, 3);
  expect(deleteEmptyLine(EditorState.create({ doc, selection }))).toBeUndefined();
});

it("removes a leading hard break without deleting the rest of the paragraph", () => {
  const line = schema.node("paragraph", null, [schema.node("hardBreak"), schema.text("One")]);
  const state = EditorState.create({ doc: schema.node("doc", null, line) });
  expect(deleteEmptyLine(state)?.doc.eq(schema.node("doc", null, paragraph))).toBe(true);
});

it("removes an empty line between blocks and places the caret at the end of the previous block", () => {
  const heading = schema.node("heading", { level: 2 }, schema.text("Title"));
  const doc = schema.node("doc", null, [heading, blank, paragraph]);
  const selection = TextSelection.create(doc, heading.nodeSize + 1);
  const state = EditorState.create({ doc, selection });
  expect(atDescriptionStart(state)).toBe(false);
  const tr = deleteEmptyLine(state);
  expect(tr?.doc.eq(schema.node("doc", null, [heading, paragraph]))).toBe(true);
  expect(tr?.selection.from).toBe(heading.nodeSize - 1);
});

it("removes an empty first list item and preserves the following item", () => {
  const item = schema.node("listItem", null, paragraph);
  const list = schema.node("bulletList", null, [schema.node("listItem", null, blank), item]);
  const state = EditorState.create({ doc: schema.node("doc", null, list) });
  const remaining = schema.node("bulletList", null, item);
  expect(deleteEmptyLine(state)?.doc.eq(schema.node("doc", null, remaining))).toBe(true);
});
