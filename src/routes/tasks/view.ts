import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { RetryTasks, TaskQuery } from "@/services/tasks/client";
import { RetryTimeline, TimelineQuery } from "@/services/timeline/client";
import { Button } from "@/components/effectcn/button";
import { editorPageActions, markdownEditorFields, taskProperties } from "@/components/editor";
import { taskTable } from "@/components/planner-tables";
import { taskEditor } from "@/app/editor-state";
import { AppDef, Message } from "@/app/model";
import { type PageData } from "@/app/page-data";
import { type EditorFeedback } from "@/app/editor-feedback";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const List = UiSchema.TaggedEnum({ Open: { id: Schema.String }, RetryTasks: {}, RetryTimeline: {} });

export const TasksView = Html.component({
  name: "TasksView",
  restore: false,
  model: Schema.Null,
  message: List,
  events: Events,
  queries: {
    tasks: { query: TaskQuery, args: () => ({}), restore: false },
    timeline: { query: TimelineQuery, args: () => ({ scope: "running" as const }), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    RetryTasks: ($) => $.run(RetryTasks.make({})),
    RetryTimeline: ($) => $.run(RetryTimeline.make({ scope: "running" })),
  },
  view: (h) => {
    const { tasks, timeline } = h.queries;
    if (tasks._tag === "Failure" || timeline._tag === "Failure") {
      const failed = tasks._tag === "Failure";
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children(failed ? "Could not load tasks." : "Could not load the timeline."),
        Button(h, { onPress: failed ? List.RetryTasks() : List.RetryTimeline() }).children("Try again"),
      );
    }
    return taskTable(h, tasks._tag === "Success" ? tasks.value : [],
      timeline._tag === "Success" ? timeline.value.projects : [],
      tasks._tag !== "Success" || timeline._tag !== "Success", (id) => List.Open({ id }));
  },
});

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
          .class("grid min-w-0 gap-3 [--planner-markdown-height:50dvh]")
          .children(
            markdownEditorFields(h, {
              kind: "task",
              recordId: id,
              fields,
              busy: opts.busy,
              changeField,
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
