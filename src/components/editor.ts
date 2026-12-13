import { Dialog, Field, Form } from "effect/ui/kit";
import { Button } from "@/components/effectcn/button";
import {
  DialogBackdrop,
  DialogPopup,
  DialogTitle,
  DialogViewport,
} from "@/components/effectcn/dialog";
import { FieldLabel, FieldRoot } from "@/components/effectcn/field";
import { inputVariants } from "@/components/effectcn/input";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { goalStatuses } from "@/services/goals/schema";
import { HABIT_ICON_LABELS } from "@/services/habits/schema";
import type { PlannerSnapshot } from "@/planner-snapshot";
import type { Editor } from "@/app/editor-state";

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
        select("status", "Status", Object.entries(goalStatuses)),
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
        .portal(h.div)
        ?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog).children(
            DialogPopup(h, dialog).children(
              DialogTitle(h, dialog).children(options.title),
              h.section.class("planner-dialog-body").children(options.body()),
            ),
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
            .class("grid min-w-0 gap-3 disabled:opacity-60")
            .attr("disabled", props.busy ? "" : undefined)
            .children(
              formFields(props.editor.kind, props.labels).map((spec) => {
                const value = props.editor.fields[spec.name] ?? "";
                return Field(h, {
                  key: spec.name,
                  view: (field) =>
                    FieldRoot(h, field).children(
                      FieldLabel(h, field).children(spec.title),
                      field.control(
                        spec.choices
                          ? h.select
                              .class(inputVariants())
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
                                .class(
                                  inputVariants({
                                    class: "h-auto min-h-20 py-2",
                                  }),
                                )
                                .attr("name", spec.name)
                                .attr("maxlength", String(spec.limit ?? 2000))
                                .prop("defaultValue", value)
                            : h.input
                                .class(inputVariants())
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
            Button(h, {
              variant: "outline",
              props: { disabled: props.busy },
              onPress: props.close,
            }).children("Cancel"),
            Button(h, {
              props: { type: "submit", disabled: props.busy },
            }).children(props.busy ? "Saving…" : "Save"),
          ),
        ),
  });
