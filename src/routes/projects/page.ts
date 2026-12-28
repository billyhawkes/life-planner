import { ListTodo } from "@krak-stack/registry/lucide-effect";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { RetryTimeline, TimelineQuery } from "@/services/timeline/client";
import { editorForm, editorTrash } from "@/components/editor";
import { panel } from "@/components/panel";
import { projectEditor, recordListSkeleton } from "@/components/records";
import { projectTable } from "@/components/planner-tables";
import { ProjectView } from "./view";
import { recordKey } from "@/app/editor-state";
import { AppDef, Message, type PlannerModel } from "@/app/model";
import { type PageData } from "@/app/page-data";
import { type EditorFeedback } from "@/app/editor-feedback";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const List = UiSchema.TaggedEnum({ Open: { id: Schema.String }, Retry: {} });

export const ProjectsView = Html.component({
  name: "ProjectsView",
  restore: false,
  model: Schema.Null,
  message: List,
  events: Events,
  queries: {
    timeline: { query: TimelineQuery, args: () => ({ scope: "running" as const }), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    Retry: ($) => $.run(RetryTimeline.make({ scope: "running" })),
  },
  view: (h) => {
    const { timeline } = h.queries;
    if (timeline._tag === "Failure") {
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children("Could not load the timeline."),
        Button(h, { onPress: List.Retry() }).children("Try again"),
      );
    }
    return projectTable(h, timeline._tag === "Success" ? timeline.value.projects : [],
      timeline._tag !== "Success", (id) => List.Open({ id }));
  },
});

export const projectPage = AppDef.fragment(
  (
    h,
    id: string,
    model: PlannerModel,
    { opts, project, projectDraft, timelineError, taskError, loading }: PageData,
    { autosaveIndicator, editorTimer }: EditorFeedback,
  ) => {
    const { tasks: taskResult, timeline } = h.queries;
    const { allTasks, data } = opts;
    if (!project)
      return timeline._tag === "Success"
        ? h.p.class("text-muted-foreground").children("Project not found.")
        : loading("project-details", "Loading project…", timelineError);
    const populated = projectEditor(project);
    return ProjectView(
      h,
      project,
      opts,
      editorForm(h, {
        ...opts,
        scope: "project-page",
        projectPage: true,
        nameActions: project.archived
          ? undefined
          : h.div
              .class("flex shrink-0 items-center gap-1")
              .attrs({ role: "group", "aria-label": "Project actions" })
              .children(
                autosaveIndicator("project", project.id),
                editorTimer("project", project.id, project.name),
                editorTrash(
                  h,
                  "Delete project",
                  opts.remove({ kind: "project", id: project.id }),
                  model.busy || opts.pendingRecords.includes(recordKey("project", project.id)),
                ),
              ),
        editor: {
          ...populated,
          kind: "project",
          fields: { ...populated.fields, ...projectDraft, ...model.projectPageSettings },
        },
        projects: data.projects,
        tasks: allTasks,
        busy: model.busy || project.archived,
        error: "",
        projectSettingsOpen: model.projectSettingsOpen,
        toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
        changeField: (name, value) => Message.ChangedProjectPageField({ id, name, value }),
        submit: (fields) => Message.SaveProjectSettings({ id, fields }),
        requestDelete: undefined,
      }),
      taskResult._tag === "Success"
        ? undefined
        : panel(
            h,
            "Tasks",
            taskError
              ? loading("project-tasks", "Loading tasks…", taskError)
              : recordListSkeleton(h, { label: "Loading tasks…", variant: "task" }),
            { icon: ListTodo },
          ),
    );
  },
);
