import { Button } from "@/components/effectcn/button";
import { editorPageActions } from "@/components/editor/modal";
import { descriptionFields } from "@/components/editor/description-fields";
import { taskProperties } from "@/services/tasks/client/components/properties";
import { taskEditor } from "@/services/tasks/client/editor";
import { AppDef, Message } from "@/planner-model";
import { type PageData } from "@/components/page-data";
import { type EditorFeedback } from "@/components/editor/feedback";

export const taskPage = AppDef.fragment(
  (
    h,
    id: string,
    { opts, pageTask, taskDraft, taskError, timelineError, loading }: PageData,
    { autosaveIndicator, editorTimer }: EditorFeedback,
  ) => {
    const { tasks: taskResult, timeline } = h.queries;
    const { data } = opts;
    const actions = editorPageActions(h, {
      item: "task",
      busy: opts.busy,
      remove: pageTask ? opts.remove({ kind: "task", id: pageTask.id }) : undefined,
      autosave: pageTask ? autosaveIndicator("task", id) : undefined,
      timer: pageTask ? editorTimer("task", id, pageTask.title) : undefined,
    });
    if (!pageTask) {
      return h.div
        .class("flex items-start justify-between gap-4")
        .children(
          taskError
            ? h.div
                .class("flex flex-wrap items-center gap-3")
                .children(
                  h.p.attr("role", "alert").children(taskError.message),
                  Button(h, { onPress: taskError.retry }).children("Try again"),
                )
            : h.p.attr("role", "status").children(taskResult._tag === "Success" ? "Task not found." : "Loading task…"),
          actions,
        );
    }
    const task = taskEditor(pageTask);
    const fields = { ...task.fields, ...taskDraft };
    const changeField = (name: string, value: string) => Message.ChangedTaskPageField({ id, name, value });
    return h.section
      .key(id)
      .class("grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]")
      .attrs({ role: "form", "aria-label": "Edit task form" })
      .children(
        h.div
          .class("grid min-w-0 gap-3 [--planner-description-height:50dvh]")
          .children(
            descriptionFields(h, {
              kind: "task",
              recordId: id,
              fields,
              busy: opts.busy,
              changeField,
              requestReference: (request) => Message.ReferenceRequested({ ...request, projectId: fields.projectId }),
              nameActions: actions,
            }),
          ),
        h.aside
          .class("grid min-w-0 gap-3 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0")
          .attr("aria-labelledby", "task-properties-heading")
          .children(
            h.h2.id("task-properties-heading").class("text-sm font-semibold").children("Properties"),
            taskProperties(
              h,
              {
                ...opts,
                editor: { ...task, fields },
                projects: data.projects.filter((project) => !project.archived || project.id === fields.projectId),
                changeField,
              },
              false,
              timeline._tag === "Success" ? undefined : loading("task-projects", "Loading projects…", timelineError),
            ),
          ),
      );
  },
);
