import { Dialog, Field, Form, Button } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import type { View } from "@effect/ui";
import { HABIT_ICON_LABELS } from "@/services/habits/schema";
import type { PlannerSnapshot } from "@/services/planner/schema";
import type { Editor } from "./data";

export const names = {
  task: "task",
  habit: "habit",
  goal: "personal goal",
  workout: "workout",
  label: "time goal",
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

const formFields = (
  kind: Editor["kind"],
  labels: PlannerSnapshot["labels"],
): FieldSpec[] => {
  const notes = field("notes", "Notes", "textarea", 2000);
  switch (kind) {
    case "task":
      return [
        field("title", "Title", "text", 200),
        field("date", "Scheduled date", "date"),
        notes,
      ];
    case "habit":
      return [
        field("name", "Name", "text", 100),
        field("startDate", "Start date", "date"),
        select("icon", "Icon", [
          ...Object.entries(HABIT_ICON_LABELS),
          ["activity", "Activity"],
        ]),
        notes,
      ];
    case "goal":
      return [
        field("title", "Title", "text", 200),
        select("status", "Status", [
          ["planned", "Not started"],
          ["active", "In progress"],
          ["achieved", "Achieved"],
        ]),
        notes,
      ];
    case "workout":
      return [
        field("activityType", "Activity"),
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
    case "label":
      return [
        field("name", "Name", "text", 100),
        field("color", "Color", "color"),
        select("goalType", "Target type", [
          ["minimum", "Minimum"],
          ["maximum", "Maximum"],
        ]),
        field("goalMinutes", "Daily target (minutes)", "number"),
        field("weeklyGoalMinutes", "Weekly target (minutes)", "number"),
      ];
    case "block":
      return [
        select(
          "labelId",
          "Time goal",
          labels.map(({ id, name }) => [id, name] as const),
        ),
        field("startTime", "Start", "datetime-local"),
        field("endTime", "End (empty if running)", "datetime-local"),
        notes,
      ];
  }
};

export const modal = <Msg>(
  h: Html.H<Msg>,
  options: {
    title: string;
    open: boolean;
    close: Msg;
    busy: boolean;
    body: () => View.Content<Msg>;
  },
) =>
  Dialog(h, {
    props: { open: options.open, disablePointerDismissal: options.busy },
    onEmit: (event) =>
      event._tag === "RequestedClose" ? options.close : undefined,
    view: (dialog) =>
      dialog
        .portal(h.dialog.class("dialog planner-dialog"))
        ?.children(
          dialog
            .popup(h.div.class("planner-dialog-panel"))
            .children(
              h.header.children(dialog.title(h.h2).children(options.title)),
              h.section.class("planner-dialog-body").children(options.body()),
            ),
        ) ?? h.span.attr("hidden", ""),
  });

export const editorForm = <Msg>(
  h: Html.H<Msg>,
  props: {
    editor: Editor;
    labels: PlannerSnapshot["labels"];
    busy: boolean;
    error: string;
    submit: (fields: Record<string, string>) => Msg;
    close: Msg;
  },
) =>
  Form(h, {
    onEmit: { Submitted: ({ fields }) => props.submit(fields) },
    view: (form) =>
      form
        .root(h.form)
        .class("planner-editor")
        .children(
          h.fieldset
            .class("fieldset")
            .attr("disabled", props.busy ? "" : undefined)
            .children(
              formFields(props.editor.kind, props.labels).map((spec) => {
                const value = props.editor.fields[spec.name] ?? "";
                return Field(h, {
                  key: spec.name,
                  view: (field) =>
                    field
                      .root(h.div)
                      .class("field")
                      .children(
                        field.label(h.label).children(spec.title),
                        field.control(
                          spec.choices
                            ? h.select
                                .class("select")
                                .attr("name", spec.name)
                                .children(
                                  spec.choices.map(([key, label]) =>
                                    h.option
                                      .key(key)
                                      .attr("value", key)
                                      .attr(
                                        "selected",
                                        key === value ? "" : undefined,
                                      )
                                      .children(label),
                                  ),
                                )
                            : spec.type === "textarea"
                              ? h.textarea
                                  .class("textarea")
                                  .attr("name", spec.name)
                                  .attr("maxlength", String(spec.limit ?? 2000))
                                  .children(value)
                              : h.input
                                  .class("input")
                                  .attr("name", spec.name)
                                  .attr("value", value)
                                  .attr("type", spec.type ?? "text")
                                  .attr(
                                    "step",
                                    spec.type === "number" ? "any" : undefined,
                                  )
                                  .attr(
                                    "maxlength",
                                    spec.limit === undefined
                                      ? undefined
                                      : String(spec.limit),
                                  ),
                        ),
                      ),
                });
              }),
            ),
          props.error &&
            h.p
              .attr("role", "alert")
              .class("alert")
              .attr("data-variant", "destructive")
              .children(props.error),
          h.footer.children(
            Button(h, { props: { disabled: props.busy }, onPress: props.close })
              .class("btn")
              .attr("data-variant", "outline")
              .children("Cancel"),
            Button(h, {
              props: { type: "submit", disabled: props.busy },
            })
              .class("btn")
              .children(props.busy ? "Saving…" : "Save"),
          ),
        ),
  });
