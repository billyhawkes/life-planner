import { Schema } from "effect";
import { Collapsible, Dialog, Field, Form, NumberField, Select } from "effect/ui/kit";
import { ColorInput } from "@krak-stack/registry/color-input/html";
import { DateInput } from "@krak-stack/registry/date-input/html";
import { IconInput } from "@krak-stack/registry/icon-input/html";
import { TimeInput } from "@krak-stack/registry/time-input/html";
import { Maximize2, Trash2 } from "@krak-stack/registry/lucide-effect";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { Button } from "@/components/effectcn/button";
import {
  CollapsiblePanel,
  CollapsibleRoot,
  CollapsibleTrigger,
} from "@/components/effectcn/collapsible";
import {
  DialogBackdrop,
  DialogCloseIcon,
  DialogPopup,
  DialogTitle,
  DialogViewport,
  type DialogSize,
} from "@/components/effectcn/dialog";
import { FieldLabel, FieldRoot } from "@/components/effectcn/field";
import { FormRoot } from "@/components/effectcn/form";
import { Input } from "@/components/effectcn/input";
import {
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
  NumberFieldLabel,
  NumberFieldRoot,
} from "@/components/effectcn/number-field";
import { Textarea } from "@/components/effectcn/textarea";
import {
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectPopup,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/components/effectcn/select";
import { Html } from "effect/ui/html";
import { UiSchema, type View } from "effect/ui";
import { blockReferenceValue, defaultProjectIcon } from "@/services/timeline/schema";
import { TimeReferencePicker } from "./time-reference-picker";
import { Status } from "@/lib/status";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import { noTaskType, TaskType, taskTypes, type Task } from "@/services/tasks/schema";
import type { TimelineData } from "@/services/timeline/schema";
import type { Editor } from "@/app/editor-state";
import { workoutActivity, workoutActivityChoices } from "@/services/workouts/activities";
import { workoutActivityIcon } from "./workout-icon";
import { RichTextDescription } from "./rich-text-description";
import { LucideIconView, taskTypeIcons } from "./record-icon";
import { StatusSelect } from "./status-select";

export const names = {
  task: "task",
  note: "note",
  habit: "habit",
  project: "project",
  workout: "workout",
  block: "time block",
} as const;

type FieldSpec = {
  name: string;
  title: string;
  type?: string;
  choices?: readonly (readonly [string, string])[];
  limit?: number;
};
const field = (
  name: string,
  title: string,
  type = "text",
  limit?: number,
): FieldSpec => ({
  name,
  title,
  type,
  ...(limit === undefined ? {} : { limit }),
});
const select = (
  name: string,
  title: string,
  choices: FieldSpec["choices"],
): FieldSpec => ({ name, title, ...(choices ? { choices } : {}) });

const noProject = "no-project";

const projectSettings = [
  field("icon", "Icon", "icon"),
  field("color", "Color", "color"),
  select("goalType", "Target type", [
    ["minimum", "Minimum"],
    ["maximum", "Maximum"],
  ]),
  field("goalMinutes", "Daily target (minutes)", "number"),
  field("weeklyGoalMinutes", "Weekly target (minutes)", "number"),
];

const taskProjects = (projects: typeof TimelineData.Type.projects) => [
  [noProject, "No project"] as const,
  ...projects.map(({ id, name, archived }) =>
    [id, archived ? `${name} (archived)` : name] as const,
  ),
];

const projectOptionIcon = <Msg>(h: Html.H<Msg>, projects: typeof TimelineData.Type.projects, id: string) =>
  h.span.class("shrink-0 [&_img]:size-3.5 [&_svg]:size-3.5").attr("aria-hidden", "true")
    .children(LucideIconView(h, projects.find((project) => project.id === id)?.icon ?? defaultProjectIcon));

const formFields = (
  kind: Exclude<Editor["kind"], "task" | "note" | "project">,
  { editor }: Pick<EditorFormProps<never>, "editor">,
): FieldSpec[] => {
  const notes = field("notes", "Notes", "textarea", 2000);
  switch (kind) {
    case "habit":
      return [
        field("name", "Name", "text", 100),
        field("startDate", "Start date", "date"),
        field("icon", "Icon", "icon"),
        notes,
      ];
    case "workout": {
      const activityType = editor.fields.activityType ?? "";
      return [
        select("activityType", "Activity", workoutActivityChoices(
          activityType ? [activityType] : [],
        ).map(({ value, label }) => [
          activityType && value === workoutActivity(activityType).value ? activityType : label,
          label,
        ])),
        field("startDate", "Start", "datetime"),
        select("status", "Status", [
          ["planned", "Planned"],
          ["completed", "Completed"],
        ]),
        field("minutes", "Duration (minutes)", "number"),
        field("seconds", "Additional seconds", "number"),
        field("distance", "Distance (km)", "number"),
        select("indoor", "Location", [
          ["false", "Outdoors"],
          ["true", "Indoors"],
        ]),
        notes,
      ];
    }
    case "block":
      return [
        field("startTime", "Start", "datetime"),
        field("endTime", "End", "datetime"),
        notes,
      ];
  }
};

export const modal = <Msg, R = never, const Nested extends View.Children<Msg> = []>(
  h: Html.H<Msg>,
  options: {
    key?: string;
    title: string;
    hideTitle?: boolean;
    open: boolean;
    close: Msg;
    exited: Msg;
    busy: boolean;
    size?: DialogSize | undefined;
    expand?: Msg | undefined;
    remove?: Msg | undefined;
    removeLabel?: string | undefined;
    autosave?: View.Content<Msg> | undefined;
    timer?: View.Content<Msg> | undefined;
    body: () => View.Content<Msg, R> | null;
    nestedDialogs?: Nested | undefined;
  },
) =>
  Dialog(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props: { open: options.open, disablePointerDismissal: options.busy },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => options.close,
      Settled: ({ open }) => (open ? undefined : options.exited),
    },
    view: (dialog) =>
      dialog.portal(h.div)?.children(
        DialogBackdrop(h, dialog),
        DialogViewport(h, dialog, { size: options.size, class: "grid-cols-1 grid-rows-1" }).children(
          DialogPopup(h, dialog, {
            size: options.size,
            class: `min-w-0 max-h-[calc(100dvh-2rem)] overflow-hidden ${options.hideTitle ? "p-4" : ""}`,
          }).children(
            DialogTitle(h, dialog, {
              class: options.hideTitle ? "sr-only" : "shrink-0 pr-8",
            }).children(options.title),
            // Leave room for focus rings without shifting the form.
             h.section
                .class("-m-1.5 min-h-0 overflow-auto overscroll-contain p-1.5",
                  options.autosave !== undefined
                    ? options.expand !== undefined ? "[--planner-name-action-inset:10rem]" : "[--planner-name-action-inset:8rem]"
                    : options.timer !== undefined && "[--planner-name-action-inset:6.5rem]")
                .children(options.body()),
              (options.timer !== undefined || options.remove !== undefined || options.expand !== undefined) &&
                h.div.class("absolute top-3.5 end-11 flex items-center gap-1").children(
                  options.timer,
                  options.autosave,
                  options.remove !== undefined && editorTrash(h, options.removeLabel ?? "Delete task", options.remove, options.busy),
                  options.expand !== undefined && Button(h, {
                    variant: "ghost",
                    size: "icon-sm",
                    class: "text-muted-foreground",
                    props: { type: "button", disabled: options.busy },
                    onPress: options.expand,
                  }).attrs({ "aria-label": "Expand editor", title: "Expand editor" }).children(Maximize2(h)),
                ),
            DialogCloseIcon(h, dialog).attr("disabled", options.busy ? "" : undefined),
          ),
        ),
        options.nestedDialogs,
      ) ?? h.span.attr("hidden", ""),
  });

export const editorTrash = <Msg>(
  h: Html.H<Msg>, label: string, remove: Msg, busy: boolean,
) => Button(h, {
  variant: "ghost",
  size: "icon-sm",
  class: "text-muted-foreground hover:text-destructive",
  props: { type: "button", disabled: busy },
  onPress: remove,
}).attrs({ "aria-label": label, title: label }).children(Trash2(h));

export const editorPageActions = <Msg>(
  h: Html.H<Msg>,
  { item, busy, remove, autosave, timer }: {
    item: "note" | "task";
    busy: boolean;
    remove?: Msg | undefined;
    autosave?: View.Content<Msg> | undefined;
    timer?: View.Content<Msg> | undefined;
  },
) =>
  h.div.class("flex items-center gap-1").children(
    timer,
    autosave,
    remove !== undefined && editorTrash(h, `Delete ${item}`, remove, busy),
  );

type EditorFormProps<Msg> = {
  editor: Editor & { kind: Exclude<Editor["kind"], "note"> };
  scope?: string;
  projectPage?: boolean;
  nameActions?: View.Content<Msg> | undefined;
  projects: typeof TimelineData.Type.projects;
  tasks: readonly Task[];
  timeZone: string;
  busy: boolean;
  error: string;
  projectSettingsOpen: boolean;
  toggleProjectSettings: (open: boolean) => Msg;
  openMenu: string | null;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
  changeField: (name: string, value: string) => Msg;
  submit: (fields: Record<string, string>) => Msg;
  requestDelete: Msg | undefined;
  saveFeedback?: View.Content<Msg> | undefined;
};

type EditorFieldProps<Msg> = Pick<EditorFormProps<Msg>,
  "editor" | "scope" | "projects" | "timeZone" | "busy" | "openMenu" | "menuOpened" | "menuClosed" | "changeField"
>;

const editorSelect = <Msg>(
  h: Html.H<Msg>,
  props: EditorFieldProps<Msg>,
  { name, title, choices }: FieldSpec,
  choiceIcon?: (value: string) => View.Content<Msg> | undefined,
  badge = false,
) => {
  const items = (choices ?? []).map(([value, label]) => ({ value, label }));
  const menuKey = `${props.scope ?? "editor"}-${name}`;
  const selected = items.find(({ value }) => value === props.editor.fields[name])?.value ??
    items[0]?.value ?? null;
  return Select(h, {
    key: name,
    props: {
      name,
      items,
      value: selected,
      open: props.openMenu === menuKey,
      disabled: props.busy || items.length === 0,
      placeholder: "No options",
      alignItemWithTrigger: false,
    },
    onEmit: {
      RequestedOpen: () => props.menuOpened(menuKey),
      RequestedClose: () => props.menuClosed(menuKey),
      Picked: ({ value }) =>
        typeof value === "string" ? props.changeField(name, value) : undefined,
      Settled: () => undefined,
    },
    view: (select) =>
      h.div.class(badge && "min-w-0 max-w-full").children(
        SelectLabel(h, select, { class: badge ? "sr-only" : undefined }).children(title),
        SelectTrigger(h, select, {
          size: badge ? "sm" : "default",
          class: badge
            ? "max-w-full min-w-0 rounded-md bg-muted/50 shadow-none"
            : "w-full min-w-0",
        }).children(
          selected !== null && choiceIcon?.(selected),
          SelectValue(h, select, { class: choiceIcon ? "flex-1 text-start" : undefined }),
          SelectIcon(h, select),
        ),
        SelectPositioner(h, select)?.children(
          SelectPopup(h, select).children(items.map(({ value, label }) =>
            SelectItem(h, select, { value }).children(
              choiceIcon?.(value),
              SelectItemText(h, select).children(label),
              SelectItemIndicator(h, select, { value }),
            ),
          )),
        ),
      ),
  });
};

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
  { kind, recordId, fields, busy, changeField, nameActions }: {
    kind: "task" | "note" | "project";
    recordId?: string | null | undefined;
    fields: Readonly<Record<string, string>>;
    busy: boolean;
    changeField: (name: string, value: string) => Msg;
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
  return h.div.class("grid min-w-0 gap-3").children(
    nameActions ? h.div.class("flex min-w-0 items-center gap-2").children(nameInput, nameActions) : nameInput,
    RichTextDescription(h, {
      key: `${kind}:${recordId ?? ""}`,
      props: {
        name: description,
        label: kind === "task" ? "Task notes" : kind === "project" ? "Project notes" : "Description",
        placeholder: kind === "note" ? "Add a description…" : "Add notes…",
        maxLength: kind === "note" ? undefined : 2000,
        value: fields[description] ?? "",
        disabled: busy,
      },
      onEmit: { Changed: ({ value }) => changeField(description, value) },
    }),
  );
};

const editorStatusSelect = <Msg>(h: Html.H<Msg>, props: EditorFieldProps<Msg>, compact: boolean) => {
  const status = props.editor.fields.status;
  const key = `${props.scope ?? "editor"}-status`;
  return StatusSelect(h, {
    key,
    status: Schema.is(Status)(status) ? status : "todo",
    compact,
    open: props.openMenu === key,
    disabled: props.busy,
    changeOpen: (open) => open ? props.menuOpened(key) : props.menuClosed(key),
    changeStatus: (value) => props.changeField("status", value),
  });
};

export const taskProperties = <Msg>(
  h: Html.H<Msg>, props: EditorFieldProps<Msg>, compact: boolean, projectFallback?: View.Content<Msg>,
) => [
  editorStatusSelect(h, props, compact),
  editorSelect(h, props, select("type", "Type", [[noTaskType, "No type"], ...Object.entries(taskTypes)]),
    (value) => Schema.is(TaskType)(value) ? taskTypeIcons[value](h, { size: 14 }) : undefined, compact),
  projectFallback ?? editorSelect(h, props, select("projectId", "Project", taskProjects(props.projects)),
    (value) => projectOptionIcon(h, props.projects, value), compact),
  DateInput(h, {
    key: "date",
    props: {
      label: "Scheduled date",
      name: "date",
      value: props.editor.fields.date ?? "",
      timeZone: props.timeZone,
      disabled: props.busy,
      ...(compact ? {
        className: "w-38 max-w-full [&_[data-slot=date-input-controls]]:h-7! " +
          "[&_[data-slot=date-input-controls]]:bg-muted/50! [&_[data-slot=date-input-controls]]:shadow-none!",
        classes: { label: "sr-only" },
        inputClassName: "px-2 text-xs",
        actionClassName: "size-5",
      } : {}),
    },
    onEmit: { ValueChanged: ({ value }) => props.changeField("date", value) },
  }),
];

const taskFields = <Msg>(h: Html.H<Msg>, props: EditorFieldProps<Msg>) => [
  markdownEditorFields(h, { ...props, kind: "task", recordId: props.editor.id, fields: props.editor.fields }),
  h.div.class("flex flex-wrap items-start gap-2").children(taskProperties(h, props, true)),
];

const editorDateTime = <Msg>(
  h: Html.H<Msg>,
  props: EditorFieldProps<Msg>,
  { name, title }: FieldSpec,
) => {
  const value = props.editor.fields[name] ?? "";
  const [date = "", time = ""] = value.split("T");
  const optionalEnd = name === "endTime";
  const change = (date: string, time: string) =>
    props.changeField(name, date || time ? `${date}T${time}` : "");
  const inputProps = {
    className: "min-w-0 grid-cols-1 gap-1.5",
    clearable: false,
    disabled: props.busy,
    required: !optionalEnd || value !== "",
  };

  return h.fieldset.class("grid min-w-0 grid-cols-1 items-start gap-2 sm:grid-cols-2").children(
    h.legend.class("sr-only").children(title),
    h.input.attrs({ type: "hidden", name }).value(value),
    DateInput(h, {
      key: name,
      props: { ...inputProps, value: date, label: `${title} date`, timeZone: props.timeZone },
      onEmit: { ValueChanged: ({ value }) => change(value, time) },
    }),
    TimeInput(h, {
      key: name,
      props: {
        ...inputProps,
        value: time,
        label: `${title} time`,
        // Restore the native time control's alignment; the shared Input uses display: block.
        inputClassName: "inline-flex items-center",
      },
      onEmit: { ValueChanged: ({ value }) => change(date, value) },
    }),
    optionalEnd && h.div.class("flex flex-wrap items-center justify-between gap-2 sm:col-span-2").children(
      h.p.class("text-xs text-muted-foreground").children("Leave the end blank if the block is still running."),
      value !== "" && Button(h, {
        variant: "ghost",
        size: "sm",
        props: { type: "button", disabled: props.busy },
        onPress: props.changeField(name, ""),
      }).children("Clear end"),
    ),
  );
};

export const editorForm = <Msg>(
  h: Html.H<Msg>,
  props: EditorFormProps<Msg>,
) =>
  Form(h, {
    onEmit: {
      Submitted: ({ fields }) => {
        if (props.editor.kind === "task" && props.editor.id !== null) return undefined;
        return props.submit({
          ...fields,
          ...(fields.projectId === noProject ? { projectId: "" } : {}),
        });
      },
    },
    view: (form) => {
      const kind = props.editor.kind;
      const markdown = kind === "task";
      const project = kind === "project";
      const editProject = project && props.editor.id !== null;
      const reference = props.editor.fields.reference ?? "";
      const referenceOptions = kind === "block" ? [
        ...props.projects.map(({ id, name, archived, icon }) => ({
          value: blockReferenceValue("project", id), label: archived ? `${name} (archived)` : name, icon,
        })),
        ...props.tasks.map(({ id, title }) => ({ value: blockReferenceValue("task", id), label: title })),
      ] : [];
      if (kind === "block" && reference && !referenceOptions.some(({ value }) => value === reference))
        referenceOptions.unshift({ value: reference, label: "Current reference" });
       const projectDescription = project && markdownEditorFields(h, { ...props, kind, recordId: props.editor.id, fields: props.editor.fields });
      const projectStatus = project && editorStatusSelect(h, props, !props.projectPage);
      const projectDetails = h.div.class("grid min-w-0 gap-3").children(projectDescription, projectStatus);
      const groups: { title?: string; fields: FieldSpec[] }[] = project
        ? [{ title: "Additional settings", fields: projectSettings }]
        : markdown ? [] : [{ fields: formFields(kind, props) }];
      const fieldsForm = FormRoot(h, form, { class: "max-w-none" })
        .attr(
          "aria-label",
          `${props.editor.id ? "Edit" : "Add"} ${names[props.editor.kind]} form`,
        )
        .attr("novalidate", markdown || editProject ? "" : undefined)
        .children(
          h.fieldset
             .class("grid min-w-0 grid-cols-1 gap-3 disabled:opacity-60")
             .attr("disabled", props.busy ? "" : undefined)
             .children(
                project && !editProject && projectDetails,
                 kind === "block" && TimeReferencePicker(h, {
                   props: { options: referenceOptions, value: reference, disabled: props.busy },
                   onEmit: { Picked: ({ value }) => props.changeField("reference", value) },
                 }),
               markdown ? taskFields(h, props) : groups.flatMap(({ title, fields }): View.Content<Msg>[] => {
              const controls = fields.map((spec) => {
                const value = props.editor.fields[spec.name] ?? "";
                 const id = `planner-${props.scope ?? "editor"}-${spec.name}`;
                if (spec.type === "icon") {
                  const project = kind === "project";
                  const icon = value || (project ? defaultProjectIcon : DEFAULT_HABIT_ICON);
                   return h.div.class("grid gap-1.5").children(
                    h.label
                      .class("text-sm font-medium")
                      .attr("for", id)
                      .children(spec.title),
                    IconInput(h, {
                      key: spec.name,
                      props: {
                        id,
                        value: icon,
                        collection: "lucide",
                        disabled: props.busy,
                        messages: { en: { select: project ? "Choose project icon" : "Choose habit icon" } },
                      },
                      onEmit: ({ value }) => props.changeField(spec.name, value),
                    }),
                    h.input.attrs({
                      type: "hidden",
                      name: spec.name,
                      value: icon,
                    }),
                  );
                }
                 if (spec.choices) {
                  const choiceIcon = spec.name === "activityType"
                    ? (value: string) => workoutActivityIcon(value)(h, { size: 15 })
                     : undefined;
                   return editorSelect(h, props, spec, choiceIcon);
                 }
                 if (spec.type === "datetime") return editorDateTime(h, props, spec);
                 if (spec.type === "date") {
                  return DateInput(h, {
                    key: spec.name,
                    props: {
                      label: spec.title,
                      name: spec.name,
                      value,
                      timeZone: props.timeZone,
                      disabled: props.busy,
                      className: "grid-cols-1 gap-1.5",
                    },
                    onEmit: {
                      ValueChanged: ({ value }) =>
                        props.changeField(spec.name, value),
                    },
                  });
                }
                if (spec.type === "number") {
                  const number = Number(value);
                  return NumberField(h, {
                    key: spec.name,
                    props: {
                      name: spec.name,
                      value: value && Number.isFinite(number) ? number : null,
                      disabled: props.busy,
                      step: "any",
                      format: { maximumFractionDigits: 20, useGrouping: false },
                    },
                    onEmit: {
                      Updated: ({ value }) =>
                        props.changeField(
                          spec.name,
                          value === null ? "" : String(value),
                        ),
                      Committed: () => undefined,
                    },
                    view: (numberField) =>
                      NumberFieldRoot(h, numberField).children(
                        NumberFieldLabel(h, numberField)
                          .attr("for", id)
                          .children(spec.title),
                        NumberFieldGroup(h, numberField, {
                          class: "w-full",
                        }).children(
                          NumberFieldDecrement(h, numberField),
                          NumberFieldInput(h, numberField, {
                            class: "flex-1 text-start",
                          }).attr("id", id),
                          NumberFieldIncrement(h, numberField),
                        ),
                      ),
                  });
                }
                return Field(h, {
                  key: spec.name,
                  props: { id },
                  view: (field) =>
                    FieldRoot(h, field).children(
                      FieldLabel(h, field).children(spec.title),
                      spec.type === "color"
                        ? ColorInput(h, {
                            props: {
                              id,
                              name: spec.name,
                              value,
                              disabled: props.busy,
                              "aria-label": spec.title,
                            },
                            onEmit: { ValueChanged: ({ value }) => props.changeField(spec.name, value) },
                          })
                        : field.control(
                            spec.type === "textarea"
                              ? Textarea(h, { class: "min-h-20" })
                                  .attr("name", spec.name)
                                  .attr("maxlength", String(spec.limit ?? 2000))
                                  .prop("defaultValue", value)
                               : Input(h, {
                                   props: { value, disabled: props.busy },
                                   onUpdate: ({ value }) =>
                                     props.changeField(spec.name, value),
                                 }).attrs({
                                   name: spec.name,
                                   maxlength:
                                     spec.limit === undefined
                                       ? undefined
                                       : String(spec.limit),
                                 }),
                          ),
                    ),
                });
              });
              return title
                ? [Collapsible(h, {
                    props: {
                      open: props.projectSettingsOpen,
                      disabled: props.busy,
                      keepMounted: true,
                    },
                    onEmit: (event) =>
                      event._tag === "Toggled" ? props.toggleProjectSettings(event.open) : undefined,
                    view: (collapsible) =>
                      CollapsibleRoot(h, collapsible, { class: "rounded-md border" }).children(
                        CollapsibleTrigger(h, collapsible).children(title),
                        CollapsiblePanel(h, collapsible)?.children(
                           h.div.class("grid gap-3 px-3 pt-1 pb-3").children(
                             controls,
                             editProject && Button(h, {
                               class: "justify-self-end",
                               props: { type: "submit", disabled: props.busy },
                             }).children(props.busy ? "Saving…" : "Save settings"),
                           ),
                        ),
                      ),
                  })]
                : controls;
            })),
          props.error &&
            Alert(h, { variant: "destructive" })
              .attr("role", "alert")
              .children(AlertTitle(h).children(props.error)),
           h.footer.class("flex items-center justify-end gap-2", !markdown && !project && "mt-4").children(
            props.requestDelete !== undefined &&
              Button(h, {
                variant: "destructive",
                class: "me-auto",
                props: { type: "button", disabled: props.busy },
                onPress: props.requestDelete,
              }).children("Delete"),
            props.saveFeedback,
             ((!markdown && !editProject) || props.editor.id === null) && Button(h, {
               props: { type: "submit", disabled: props.busy },
             }).children(props.busy ? "Saving…" : project ? "Create project" : "Save"),
          ),
         );
      if (!editProject) return fieldsForm;
      if (!props.projectPage) return h.div.class("grid gap-3").children(projectDetails, fieldsForm);
      return h.div.class("grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]").children(
        projectDescription,
        h.aside
          .class("grid min-w-0 gap-3 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0")
          .attr("aria-label", "Properties")
          .children(
            h.h2.class("text-sm font-semibold").children("Properties"),
            projectStatus,
            fieldsForm,
          ),
      );
    },
  });
