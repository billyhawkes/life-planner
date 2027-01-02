import { Collapsible, Field, Form, NumberField } from "effect/ui/kit";
import { ColorInput } from "@krak-stack/registry/color-input/html";
import { DateInput } from "@krak-stack/registry/date-input/html";
import { IconInput } from "@krak-stack/registry/icon-input/html";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import { Button } from "@/components/effectcn/button";
import { CollapsiblePanel, CollapsibleRoot, CollapsibleTrigger } from "@/components/effectcn/collapsible";
import { FieldLabel, FieldRoot } from "@/components/effectcn/field";
import { FormRoot } from "@/components/effectcn/form";
import { Input } from "@/components/effectcn/input";
import { NumberFieldDecrement, NumberFieldGroup, NumberFieldIncrement, NumberFieldInput, NumberFieldLabel, NumberFieldRoot } from "@/components/effectcn/number-field";
import { Textarea } from "@/components/effectcn/textarea";
import { Html } from "effect/ui/html";
import { type View } from "effect/ui";
import { blockReferenceValue } from "@/services/timeline/schema";
import { defaultProjectIcon } from "@/services/projects/schema";
import { TimeReferencePicker } from "@/services/timeline/client/components/time-reference-picker";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import type { Editor } from "@/lib/editor";
import { workoutActivityIcon } from "@/services/workouts/client/components/workout-icon";
import { editorDateTime, editorSelect, editorStatusSelect, field, type EditorFormProps, type FieldSpec } from "./fields";
import { descriptionFields } from "./description-fields";
import { noProject, taskFields } from "@/services/tasks/client/components/properties";
import { projectSettings } from "@/services/projects/client/components/project-fields";
import { workoutFields } from "@/services/workouts/client/components/workout-fields";

export const names = {
  task: "task",
  note: "note",
  habit: "habit",
  project: "project",
  workout: "workout",
  block: "time block",
} as const;

const formFields = (
  kind: Exclude<Editor["kind"], "task" | "note" | "project">,
  { editor }: Pick<EditorFormProps<never>, "editor">,
): FieldSpec[] => {
  const notes = field("notes", "Notes", "textarea");
  switch (kind) {
    case "habit":
      return [
        field("name", "Name", "text", 100),
        field("startDate", "Start date", "date"),
        field("icon", "Icon", "icon"),
        notes,
      ];
    case "workout": {
      return workoutFields(editor, notes);
    }
    case "block":
      return [
        field("startTime", "Start", "datetime"),
        field("endTime", "End", "datetime"),
        notes,
      ];
  }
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
      const task = kind === "task";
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
       const projectDescription = project && descriptionFields(h, { ...props, kind, recordId: props.editor.id, fields: props.editor.fields });
      const projectStatus = project && editorStatusSelect(h, props, !props.projectPage);
      const projectDetails = h.div.class("grid min-w-0 gap-3").children(projectDescription, projectStatus);
      const groups: { title?: string; fields: FieldSpec[] }[] = project
        ? [{ title: "Additional settings", fields: projectSettings }]
        : task ? [] : [{ fields: formFields(kind, props) }];
      const fieldsForm = FormRoot(h, form, { class: "max-w-none" })
        .attr(
          "aria-label",
          `${props.editor.id ? "Edit" : "Add"} ${names[props.editor.kind]} form`,
        )
        .attr("novalidate", task || editProject ? "" : undefined)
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
               task ? taskFields(h, props) : groups.flatMap(({ title, fields }): View.Content<Msg>[] => {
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
                                  .attr("maxlength", spec.limit?.toString())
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
           h.footer.class("flex items-center justify-end gap-2", !task && !project && "mt-4").children(
            props.requestDelete !== undefined &&
              Button(h, {
                variant: "destructive",
                class: "me-auto",
                props: { type: "button", disabled: props.busy },
                onPress: props.requestDelete,
              }).children("Delete"),
            props.saveFeedback,
             ((!task && !editProject) || props.editor.id === null) && Button(h, {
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
