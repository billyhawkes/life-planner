import { Schema } from "effect";
import { Input } from "@/components/effectcn/input";
import { Html } from "effect/ui/html";
import { Component, Mount, UiSchema, type View } from "effect/ui";
import { RichTextDescription } from "@/components/rich-text-description";
import { DescriptionInteractions } from "./description-extension";
import type { ReferenceRequest } from "./reference";


const TitleInputMessage = UiSchema.TaggedEnum({
  Focused: {},
  Blurred: {},
  Edited: { value: Schema.String },
});
const TitleInputEvent = UiSchema.TaggedEnum({ Changed: { value: Schema.String } });

const EditorTitleInput = Html.component({
  name: "EditorTitleInput",
  props: Schema.Struct({
    kind: Schema.Literals(["task", "note", "project"]),
    value: Schema.String,
    busy: Schema.Boolean,
    inlineActions: Schema.Boolean,
  }),
  model: Schema.NullOr(Schema.String),
  message: TitleInputMessage,
  events: TitleInputEvent,
  restore: false,
}).make({
  init: () => null,
  update: {
    Focused: ($) => $.props.value,
    Blurred: () => null,
    Edited: ($, { value }) =>
      $.set($.model === null ? null : value).emit(TitleInputEvent.Changed({ value })),
  },
  view: (h, focusedValue) => {
    const { kind, value, busy, inlineActions } = h.props;
    const task = kind === "task";
    // The server can trim a title on autosave. Keep the live text, including
    // the space before the next word, until focus leaves the input.
    return Input(h, {
      props: { value: focusedValue ?? value, disabled: busy },
      class: "h-auto min-w-0 border-0 bg-transparent pt-2 pb-0 ps-1 text-lg/tight font-semibold shadow-none focus-visible:ring-0 sm:text-xl/tight" +
        (inlineActions ? " flex-1" : task ? " pe-[var(--planner-name-action-inset,7rem)]"
          : " pe-[var(--planner-name-action-inset,4.5rem)]"),
      onUpdate: TitleInputMessage.Edited,
    }).attrs({
      name: task ? "title" : "name",
      "data-editor-title": "",
      "aria-label": task ? "Title" : "Name",
      placeholder: task ? "Task title" : kind === "project" ? "Project name" : "Note name",
      maxlength: "200",
      required: "",
    })
      .on("focus", TitleInputMessage.Focused())
      .on("blur", TitleInputMessage.Blurred());
  },
});

export const markdownEditorFields = <Msg>(
  h: Html.H<Msg>,
  { kind, recordId, fields, busy, changeField, nameActions, requestReference, allowTaskCreation = true }: {
    kind: "task" | "note" | "project";
    recordId?: string | null | undefined;
    fields: Readonly<Record<string, string>>;
    busy: boolean;
    changeField: (name: string, value: string) => Msg;
    requestReference?: ((request: ReferenceRequest) => Msg) | undefined;
    allowTaskCreation?: boolean;
    nameActions?: View.Content<Msg> | undefined;
  },
) => {
  const name = kind === "task" ? "title" : "name";
  const description = kind === "note" ? "description" : "notes";
  const nameInput = EditorTitleInput(h, {
    key: `${kind}:${recordId ?? ""}`,
    props: { kind, value: fields[name] ?? "", busy, inlineActions: nameActions !== undefined },
    onEmit: { Changed: ({ value }) => changeField(name, value) },
  });
  const interactions = DescriptionInteractions({}).pipe(
    Mount.map((request) => busy || !requestReference ? Component.noop : requestReference(request)),
  );
  return h.div.key(`${kind}:${recordId ?? ""}`).attr("data-description-fields", "").class("grid min-w-0 gap-3").onMount(interactions).children(
    nameActions ? h.div.class("flex min-w-0 items-center gap-2").children(nameInput, nameActions) : nameInput,
    RichTextDescription(h, {
      key: `${kind}:${recordId ?? ""}`,
      props: {
        name: description,
        label: kind === "task" ? "Task notes" : kind === "project" ? "Project notes" : "Description",
        placeholder: kind === "note" ? "Add a description…" : "Add notes…",
        value: fields[description] ?? "",
        disabled: busy,
        references: requestReference ? (allowTaskCreation ? "create" : "pick") : undefined,
      },
      onEmit: { Changed: ({ value }) => changeField(description, value) },
    }),
  );
};
