import { Collapsible, Dialog, Field, Form, NumberField, Select } from "effect/ui/kit";
import { ColorInput } from "@krak-stack/registry/color-input/html";
import { DateInput } from "@krak-stack/registry/date-input/html";
import { IconInput } from "@krak-stack/registry/icon-input/html";
import { CircleCheck, CircleDashed, CircleDot, FolderOpen } from "@krak-stack/registry/lucide-effect";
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
import { Input, inputVariants } from "@/components/effectcn/input";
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
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { projectStatuses } from "@/services/timeline/schema";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import type { TimelineData } from "@/services/timeline/schema";
import type { Editor } from "@/app/editor-state";
import { workoutActivity, workoutActivityChoices } from "@/services/workouts/activities";
import { workoutActivityIcon } from "./workout-icon";
import { taskNotes } from "./task-notes";

export const names = {
  task: "task",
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

const projectStatusIcon = <Msg>(h: Html.H<Msg>, status: string) => {
  const Icon = status === "planned" ? CircleDashed
    : status === "active" ? CircleDot
    : status === "achieved" ? CircleCheck
    : undefined;
  return Icon && h.span
    .attrs({ "aria-hidden": "true", "data-slot": "project-status-icon" })
    .class("shrink-0 text-muted-foreground")
    .children(Icon(h, { size: 15 }));
};

const projectSettings = [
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

const formFields = (
  kind: Exclude<Editor["kind"], "task">,
  projects: typeof TimelineData.Type.projects,
  activityType: string,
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
    case "project":
      return [
        field("name", "Name", "text", 200),
        select("status", "Status", Object.entries(projectStatuses)),
        notes,
      ];
    case "workout":
      return [
        select("activityType", "Activity", workoutActivityChoices(
          activityType ? [activityType] : [],
        ).map(({ value, label }) => [
          activityType && value === workoutActivity(activityType).value ? activityType : label,
          label,
        ])),
        field("startDate", "Start", "datetime-local"),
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
    case "block":
      return [
        select(
          "labelId",
          "Project",
          projects.map(({ id, name }) => [id, name] as const),
        ),
        field("startTime", "Start", "datetime-local"),
        field("endTime", "End (empty if running)", "datetime-local"),
        notes,
      ];
  }
};

export const modal = <Msg, R = never>(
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
    body: () => View.Content<Msg, R> | null;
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
        DialogViewport(h, dialog, { class: "grid-cols-1 grid-rows-1" }).children(
          DialogPopup(h, dialog, {
            size: options.size,
            class: `min-w-0 max-h-[calc(100dvh-2rem)] overflow-hidden ${options.hideTitle ? "p-4" : ""}`,
          }).children(
            DialogTitle(h, dialog, {
              class: options.hideTitle ? "sr-only" : "shrink-0 pr-8",
            }).children(options.title),
            // Leave room for focus rings without shifting the form.
            h.section
              .class("-m-1.5 min-h-0 overflow-auto overscroll-contain p-1.5")
              .children(options.body()),
            DialogCloseIcon(h, dialog).attr("disabled", options.busy ? "" : undefined),
          ),
        ),
      ) ?? h.span.attr("hidden", ""),
  });

type EditorFormProps<Msg> = {
  editor: Editor;
  projects: typeof TimelineData.Type.projects;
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
};

const editorSelect = <Msg>(
  h: Html.H<Msg>,
  props: EditorFormProps<Msg>,
  { name, title, choices }: FieldSpec,
  choiceIcon?: (value: string) => View.Content<Msg> | undefined,
  badge = false,
) => {
  const items = (choices ?? []).map(([value, label]) => ({ value, label }));
  const menuKey = `editor-${name}`;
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

const taskFields = <Msg>(h: Html.H<Msg>, props: EditorFormProps<Msg>) => {
  const { fields } = props.editor;
  return [
    h.div.class("grid min-w-0 gap-3").children(
      Input(h, {
        props: { value: fields.title ?? "", disabled: props.busy },
        class: "h-auto border-0 bg-transparent pt-2 pb-0 ps-1 pe-10 text-lg/tight font-semibold shadow-none focus-visible:ring-0 sm:text-xl/tight",
        onUpdate: ({ value }) => props.changeField("title", value),
      }).attrs({
        name: "title",
        "aria-label": "Title",
        placeholder: "Task title",
        maxlength: "200",
        required: "",
      }),
      taskNotes(h, {
        value: fields.notes ?? "",
        disabled: props.busy,
        change: (value) => props.changeField("notes", value),
      }),
    ),
    h.div.class("flex flex-wrap items-start gap-2").children(
      editorSelect(h, props, select("completed", "Progress", [
        ["false", "To do"],
        ["true", "Done"],
      ]), (value) => (value === "true" ? CircleCheck : CircleDashed)(h, { size: 14 }), true),
      editorSelect(h, props, select("projectId", "Project", taskProjects(props.projects)),
        () => FolderOpen(h, { size: 14 }), true),
      DateInput(h, {
        key: "date",
        props: {
          label: "Scheduled date",
          name: "date",
          value: fields.date ?? "",
          disabled: props.busy,
          className: "w-38 [&_[data-slot=date-input-controls]]:h-7! " +
            "[&_[data-slot=date-input-controls]]:bg-muted/50! [&_[data-slot=date-input-controls]]:shadow-none!",
          classes: { label: "sr-only" },
          inputClassName: "px-2 text-xs",
          actionClassName: "size-5",
        },
        onEmit: { ValueChanged: ({ value }) => props.changeField("date", value) },
      }),
    ),
  ];
};

export const editorForm = <Msg>(
  h: Html.H<Msg>,
  props: EditorFormProps<Msg>,
) =>
  Form(h, {
    onEmit: {
      Submitted: ({ fields }) =>
        props.submit(fields.projectId === noProject ? { ...fields, projectId: "" } : fields),
    },
    view: (form) => {
      const groups: { title?: string; fields: FieldSpec[] }[] = props.editor.kind === "task" ? [] : [
        {
          fields: formFields(
            props.editor.kind,
            props.projects,
            props.editor.fields.activityType ?? "",
          ),
        },
      ];
      if (props.editor.kind === "project")
        groups.push({ title: "Additional settings", fields: projectSettings });
      return FormRoot(h, form, { class: "max-w-none" })
        .attr(
          "aria-label",
          `${props.editor.id ? "Edit" : "Add"} ${names[props.editor.kind]} form`,
        )
        .children(
          h.fieldset
            .class("grid min-w-0 gap-3 disabled:opacity-60")
            .attr("disabled", props.busy ? "" : undefined)
            .children(props.editor.kind === "task" ? taskFields(h, props) : groups.flatMap(({ title, fields }): View.Content<Msg>[] => {
              const controls = fields.map((spec) => {
                const value = props.editor.fields[spec.name] ?? "";
                const id = `planner-editor-${spec.name}`;
                if (spec.type === "icon") {
                  const icon = value || DEFAULT_HABIT_ICON;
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
                        messages: { en: { select: "Choose habit icon" } },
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
                    : props.editor.kind === "project" && spec.name === "status"
                      ? (value: string) => projectStatusIcon(h, value)
                      : undefined;
                   return editorSelect(h, props, spec, choiceIcon);
                }
                if (spec.type === "date") {
                  return DateInput(h, {
                    key: spec.name,
                    props: {
                      label: spec.title,
                      name: spec.name,
                      value,
                      disabled: props.busy,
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
                              defaultValue: value,
                              disabled: props.busy,
                              "aria-label": spec.title,
                            },
                          })
                        : field.control(
                            spec.type === "textarea"
                              ? Textarea(h, { class: "min-h-20" })
                                  .attr("name", spec.name)
                                  .attr("maxlength", String(spec.limit ?? 2000))
                                  .prop("defaultValue", value)
                              : spec.type === "datetime-local"
                                ? h.input.class(inputVariants()).attrs({
                                    name: spec.name,
                                    type: "datetime-local",
                                    value,
                                  })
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
                          h.div.class("grid gap-3 px-3 pt-1 pb-3").children(controls),
                        ),
                      ),
                  })]
                : controls;
            })),
          props.error &&
            Alert(h, { variant: "destructive" })
              .attr("role", "alert")
              .children(AlertTitle(h).children(props.error)),
          h.footer.class("flex items-center justify-end gap-2", props.editor.kind !== "task" && "mt-4").children(
            props.requestDelete !== undefined &&
              Button(h, {
                variant: "destructive",
                class: "me-auto",
                props: { type: "button", disabled: props.busy },
                onPress: props.requestDelete,
              }).children("Delete"),
            Button(h, {
              props: { type: "submit", disabled: props.busy },
            }).children(props.busy ? "Saving…" : "Save"),
          ),
        );
    },
  });
