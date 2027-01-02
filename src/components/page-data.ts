import { workoutScheduleFor } from "@/services/workouts/client/queries";
import { Loading } from "@krak-stack/registry/loading/html";
import { Button } from "@/components/effectcn/button";
import { descriptionPreview } from "@/components/rich-text-description";
import { plannerDate } from "@/lib/planner-date";
import { newNoteId } from "@/routes/notes/route";
import { type PlannerData } from "@/lib/planner-data";
import { Action, DeleteTarget, Editor, recordKey } from "@/lib/editor";
import { AppDef, Message, type PlannerModel } from "@/planner-model";

export const pageData = AppDef.fragment((h, model: PlannerModel) => {
  const today = plannerDate(model.now, model.timeZone);
  const schedule = workoutScheduleFor(model.route, today);
  const day = schedule?.day ?? today;
  const month = schedule?.month ?? today.slice(0, 7);
  const { timeline, tasks: taskResult, habits, workouts } = h.queries;
  const search = (model.route._tag === "dashboard" ? (model.route.search.search ?? "") : (schedule?.search ?? ""))
    .trim()
    .toLowerCase();
  const allTasks = taskResult._tag === "Success" ? taskResult.value : [];
  const tasks = search ? allTasks.filter((task) =>
    `${task.title} ${descriptionPreview(task.notes)}`.toLowerCase().includes(search),
  ) : allTasks;
  const occurrences =
    habits._tag === "Success"
      ? habits.value.filter(({ habit, completed }) =>
          `${habit.name} ${habit.notes} ${completed ? "completed" : "planned"}`.toLowerCase().includes(search),
        )
      : [];
  const data: PlannerData = {
    projects: timeline._tag === "Success" ? timeline.value.projects : [],
    blocks: timeline._tag === "Success" ? timeline.value.blocks : [],
    tasks,
    days:
      workouts._tag === "Success"
        ? workouts.value.map((entry) => ({
            ...entry,
            tasks: tasks.filter((task) => task.date === entry.date),
            habits: occurrences.filter((habit) => habit.date === entry.date),
          }))
        : [],
  };
  const ready =
    timeline._tag === "Success" &&
    taskResult._tag === "Success" &&
    (!schedule || (habits._tag === "Success" && workouts._tag === "Success"));
  const timelineError =
    timeline._tag === "Failure"
      ? { message: "Could not load the timeline.", retry: Message.RequestedRetry({ source: "timeline" }) }
      : undefined;
  const taskError =
    taskResult._tag === "Failure"
      ? { message: "Could not load tasks.", retry: Message.RequestedTaskRetry() }
      : undefined;
  const workoutError = { message: "Could not load workouts.", retry: Message.RequestedRetry({ source: "workouts" }) };
  const loadError =
    timelineError ??
    taskError ??
    (schedule && habits._tag === "Failure"
      ? { message: "Could not load habits.", retry: Message.RequestedRetry({ source: "habits" }) }
      : schedule && workouts._tag === "Failure"
        ? workoutError
        : undefined);
  const loading = (key: string, label: string, error?: typeof loadError) =>
    error
      ? h.div
          .class("flex flex-wrap items-center gap-[0.65rem]")
          .children(
            h.p.attr("role", "alert").children(error.message),
            Button(h, { onPress: error.retry }).children("Try again"),
          )
      : Loading(h, { key, props: { variant: "inline", label } });
  const projectId = model.route._tag === "project" ? model.route.params.id : undefined;
  const project = data.projects.find(({ id }) => id === projectId);
  const projectDraft = projectId === undefined ? undefined : model.autosaves[recordKey("project", projectId)]?.fields;
  const noteId = model.route._tag === "note" && model.route.params.id !== newNoteId ? model.route.params.id : null;
  const noteResult = h.queries.notes;
  const note = noteResult._tag === "Success" ? noteResult.value.find(({ id }) => id === noteId) : undefined;
  const noteDraft = noteId === null ? undefined : model.autosaves[recordKey("note", noteId)]?.fields;
  const taskId = model.route._tag === "task" ? model.route.params.id : undefined;
  const pageTask = taskId === undefined ? undefined : allTasks.find(({ id }) => id === taskId);
  const taskDraft = taskId ? model.autosaves[recordKey("task", taskId)]?.fields : undefined;
  const opts = {
    allTasks,
    data,
    timeZone: model.timeZone,
    busy: model.busy,
    edit: (editor: Editor) => Message.Edit({ editor }),
    remove: (target: DeleteTarget) => Message.DeleteRequested({ target }),
    act: (action: Action) => Message.Acted({ action }),
    pendingRecords: [
      ...model.pendingRecords,
      ...Object.entries(model.autosaves).flatMap(([key, draft]) =>
        draft.kind !== "note" && (draft.status === "waiting" || draft.status === "saving") ? [key] : [],
      ),
    ],
    openMenu: model.openMenu,
    createForDay: (day: string) => Message.OpenPalette({ day }),
    menuOpened: (key: string) => Message.RequestedOpenPlannerMenu({ key }),
    menuClosed: (key: string) => Message.RequestedClosePlannerMenu({ key }),
  };
  const session = data.blocks.find((block) => block.endTime === null);
  const weekDay = schedule?.week ?? today;

  return {
    today,
    day,
    weekDay,
    month,
    opts,
    session,
    loading,
    taskError,
    timelineError,
    loadError,
    ready,
    projectId,
    project,
    projectDraft,
    noteId,
    note,
    noteDraft,
    pageTask,
    taskDraft,
  };
});
export type PageData = ReturnType<typeof pageData>;
