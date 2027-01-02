import { Schema } from "effect";
import { DateInput } from "@krak-stack/registry/date-input/html";
import { Html } from "effect/ui/html";
import { type View } from "effect/ui";
import { defaultProjectIcon } from "@/services/projects/schema";
import { noTaskType, TaskType, taskTypes } from "@/services/tasks/schema";
import type { TimelineData } from "@/services/timeline/schema";
import { LucideIconView, taskTypeIcons } from "@/components/record-icon";
import { editorSelect, editorStatusSelect, select, type EditorFieldProps } from "@/components/editor/fields";
import { descriptionFields } from "@/components/editor/description-fields";

export const noProject = "no-project";

const taskProjects = (projects: typeof TimelineData.Type.projects) => [
  [noProject, "No project"] as const,
  ...projects.map(({ id, name, archived }) =>
    [id, archived ? `${name} (archived)` : name] as const,
  ),
];

const projectOptionIcon = <Msg>(h: Html.H<Msg>, projects: typeof TimelineData.Type.projects, id: string) =>
  h.span.class("shrink-0 [&_img]:size-3.5 [&_svg]:size-3.5").attr("aria-hidden", "true")
    .children(LucideIconView(h, projects.find((project) => project.id === id)?.icon ?? defaultProjectIcon));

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

export const taskFields = <Msg>(h: Html.H<Msg>, props: EditorFieldProps<Msg>) => [
  descriptionFields(h, { ...props, kind: "task", recordId: props.editor.id, fields: props.editor.fields }),
  h.div.class("flex flex-wrap items-start gap-2").children(taskProperties(h, props, true)),
];
