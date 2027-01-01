import { ListTodo } from "@krak-stack/registry/lucide-effect";
import { editorTrash } from "@/components/editor/modal";
import { editorForm } from "@/components/editor";
import { panel } from "@/components/panel";
import { projectEditor } from "@/services/timeline/client/project-editor";
import { recordListSkeleton } from "@/components/records";
import { ProjectView } from "@/services/timeline/client/components/project-view";
import { recordKey } from "@/lib/editor";
import { AppDef, Message, type PlannerModel } from "@/planner-model";
import { type PageData } from "@/components/page-data";
import { type EditorFeedback } from "@/components/editor/feedback";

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
          fields: { ...populated.fields, ...projectDraft, ...h.reads.projectSettings.fields },
        },
        projects: data.projects,
        tasks: allTasks,
        busy: model.busy || project.archived,
        error: "",
        projectSettingsOpen: h.reads.projectSettings.open,
        toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
        changeField: (name, value) => Message.ChangedProjectPageField({ id, name, value }),
        requestReference: (request) => Message.ReferenceRequested({ ...request, projectId: id }),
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
