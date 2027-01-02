import { Command, Component, Router } from "effect/ui";
import { InsertReference, type Reference } from "./reference";
import { Effect } from "effect";
import { plannerDate } from "@/lib/planner-date";
import { CancelTimer, CreateBlock, DeleteBlock, StartTimer, StopTimer, UpdateBlock } from "@/services/timeline/client";
import { CreateProject, DeleteProject, UpdateProject } from "@/services/projects/client";
import { decodeBlockForm, TimelineError } from "@/services/timeline/schema";
import { decodeProjectForm, ProjectError } from "@/services/projects/schema";
import { CreateTask, DeleteTask, UpdateTask } from "@/services/tasks/client";
import { decodeTaskForm } from "@/services/tasks/schema";
import { CreateNote, DeleteNote } from "@/services/notes/client";
import { decodeNoteForm } from "@/services/notes/schema";
import { CompleteHabit, CreateHabit, DeleteHabit, UpdateHabit } from "@/services/habits/client";
import { decodeHabitForm } from "@/services/habits/schema";
import { CreateWorkout, DeleteWorkout, UpdateWorkout } from "@/services/workouts/client";
import { decodeWorkoutForm } from "@/services/workouts/schema";
import { PlannerRoute } from "@/router";
import { habitScheduleFor, timelineScope } from "@/lib/planner-data";
import { Action, backgroundRecordKey, recordKey } from "@/lib/editor";
import { Message, TimerPrompt, type PlannerUpdates } from "@/planner-model";
import { waitForAutosave, withoutAutosave } from "./autosave";

export const insertReference = (token: string, reference: Reference) =>
  InsertReference.make({ token, reference }).pipe(Command.map((ok) => ok ? Component.noop : Message.ReferenceFailed()));

const mutate = (action: Action, route: PlannerRoute, today: string, key?: string) => {
  const succeeded = (notice: string) => (key ? Message.RecordSettled({ key }) : Message.Saved({ notice }));
  const failed = (message: string) =>
    key ? Message.RecordSettled({ key, error: message }) : Message.SaveFailed({ message });
  const isTimer = action._tag === "Start" || action._tag === "Stop" || action._tag === "CancelTimer";
  const result = Command.match({
    onSuccess: () => (isTimer ? Message.TimerSaved() : succeeded("")),
    onFailure: (error: unknown) =>
      error instanceof ProjectError ? failed(error.message) : error instanceof TimelineError
        ? action._tag === "Start" && !action.confirmMaximum && error.maximumReached
          ? Message.TimerLimitReached({ target: action, message: error.message })
          : failed(error.message)
        : failed("The change could not be saved. Please try again."),
  });
  const save = <A, E, C>(decoded: Effect.Effect<A, E>, issue: (payload: A) => C) => {
    const payload = Effect.runSync(Effect.option(decoded));
    return payload._tag === "Some" ? issue(payload.value) : undefined;
  };
  switch (action._tag) {
    case "Save": {
      const { kind, id, fields } = action.editor;
      switch (kind) {
        case "task":
          return id ? undefined : save(decodeTaskForm(fields), (payload) => CreateTask.make({ payload }).pipe(
            Command.afterRefetch("5 seconds"),
            Command.match({
              onSuccess: ({ id, title }) => Message.Saved({ notice: "", reference: { kind: "task", id, label: title } }),
              onFailure: () => failed("The task could not be saved. Please try again."),
            }),
          ));
        case "note":
          return id
            ? undefined
            : save(decodeNoteForm(fields), (payload) =>
                CreateNote.make({ payload }).pipe(
                  Command.afterRefetch("5 seconds"),
                  Command.match({
                    onSuccess: ({ id }) => Message.NoteCreated({ id }),
                    onFailure: () => failed("The note could not be saved. Please try again."),
                  }),
                ),
              );
        case "habit":
          return save(decodeHabitForm(fields), (payload) =>
            id
              ? UpdateHabit.make({ params: { id }, payload }).pipe(result)
              : CreateHabit.make({ payload }).pipe(Command.afterRefetch("5 seconds"), result),
          );
        case "workout":
          return save(decodeWorkoutForm(fields), (payload) =>
            id
              ? UpdateWorkout.make({
                  id,
                  payload: {
                    ...payload,
                    distanceKilometres: payload.distanceKilometres ?? null,
                    notes: payload.notes ?? null,
                  },
                }).pipe(result)
              : CreateWorkout.make({ payload }).pipe(Command.afterRefetch("5 seconds"), result),
          );
        case "project":
          return save(decodeProjectForm(fields), (payload) =>
            id
              ? UpdateProject.make({ params: { id }, payload }).pipe(result)
              : CreateProject.make({ payload }).pipe(Command.afterRefetch("5 seconds"), result),
          );
        case "block":
          return save(decodeBlockForm(fields), (payload) =>
            id ? UpdateBlock.make({ id, payload }).pipe(result)
              : CreateBlock.make({ payload }).pipe(Command.afterRefetch("5 seconds"), result),
          );
      }
    }
    case "Delete": {
      const args = { params: { id: action.id } };
      switch (action.kind) {
        case "task":
          return DeleteTask.make(args).pipe(
            Command.match({
              onSuccess: () => Message.Saved({ notice: "", deletedRecord: { kind: "task", id: action.id } }),
              onFailure: () => failed("The task could not be deleted. Please try again."),
            }),
          );
        case "note":
          return DeleteNote.make(args).pipe(
            Command.match({
              onSuccess: () => Message.NoteDeleted({ id: action.id }),
              onFailure: () => failed("The note could not be deleted. Please try again."),
            }),
          );
        case "habit":
          return DeleteHabit.make(args).pipe(result);
        case "workout":
          return DeleteWorkout.make(args).pipe(result);
        case "project":
          return DeleteProject.make(args).pipe(
            Command.match({
              onSuccess: () => Message.Saved({ notice: "", deletedRecord: { kind: "project", id: action.id } }),
              onFailure: (error) =>
                failed(
                  error instanceof ProjectError
                    ? error.message
                    : "The project could not be deleted. Please try again.",
                ),
            }),
          );
        case "block":
          return DeleteBlock.make(args).pipe(result);
      }
    }
    case "UpdateTask":
      return UpdateTask.make({ params: { id: action.id }, payload: action.payload }).pipe(result);
    case "UpdateProjectStatus":
      return UpdateProject.make({ params: { id: action.id }, payload: { status: action.status } }).pipe(result);
    case "CompleteHabit":
      return CompleteHabit.make({
        id: action.id,
        date: action.date,
        completed: action.completed,
        schedule: habitScheduleFor(route, today),
      }).pipe(result);
    case "UpdateWorkout":
      return UpdateWorkout.make({
        id: action.id,
        payload: action.payload,
        moveTo: action.moveTo,
      }).pipe(result);
    case "AdjustBlock":
      return UpdateBlock.make({
        id: action.id,
        payload: action.payload,
        scope: timelineScope(route),
      }).pipe(result);
    case "Start": {
      const { _tag, ...payload } = action;
      return StartTimer.make({ payload }).pipe(Command.afterRefetch("5 seconds"), result);
    }
    case "Stop":
      return StopTimer.make({ params: { id: action.id } }).pipe(result);
    case "CancelTimer":
      return CancelTimer.make({ params: { id: action.id } }).pipe(result);
  }
};

export const recordUpdates = {
  Acted: ($, { action }) => {
    if ($.model.busy) return $.model;
    if (
      action._tag === "Save" &&
      action.editor.id !== null &&
      $.model.pendingRecords.includes(recordKey(action.editor.kind, action.editor.id))
    )
      return $.model;
    const { route, now, timeZone } = $.model;
    const today = plannerDate(now, timeZone);
    const key = backgroundRecordKey(action);
    if (key) {
      const status = $.model.autosaves[key]?.status;
      if ($.model.pendingRecords.includes(key) || status === "waiting" || status === "saving") return $.model;
    }
    const command = mutate(action, route, today, key);
    if (!command)
      return $.evolve({
        openMenu: null,
        notice: "",
        error: "Check the entered values and try again.",
      });
    if (key) {
      return $.evolve({
        pendingRecords: [...$.model.pendingRecords, key],
        recordError: "",
      }).run(command);
    }
    return $.evolve({
      busy: true,
      editorClosing: $.model.editorClosing || (action._tag === "Save" && !!$.model.editor && !$.model.textTask),
      openMenu: null,
      error: "",
      notice: "",
    }).run(command);
  },
  RecordSettled: ($, { key, error }) => {
    const next = $.evolve({
      pendingRecords: $.model.pendingRecords.filter((pending) => pending !== key),
      ...(error ? { recordError: error } : {}),
    });
    const autosave = $.model.autosaves[key];
    return autosave?.status === "waiting" ? next.run(waitForAutosave.make({ key, revision: autosave.revision })) : next;
  },
  DeleteRequested: ($, { target }) =>
    $.model.busy || $.model.pendingRecords.includes(recordKey(target.kind, target.id))
      ? $.model
      : $.evolve({
          deleteTarget: target,
          timerPrompt: null,
          confirmationClosing: false,
          confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
          openMenu: null,
          error: "",
        }),
  TimerCancelRequested: ($, { id }) =>
    $.model.busy
      ? $.model
      : $.evolve({
          deleteTarget: null,
          timerPrompt: TimerPrompt.Discard({ id }),
          confirmationClosing: false,
          confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
          openMenu: null,
          error: "",
        }),
  TimerLimitReached: ($, { target, message }) =>
    $.evolve({
      busy: false,
      deleteTarget: null,
      timerPrompt: TimerPrompt.Limit({ target, message }),
      confirmationClosing: false,
      confirmationInEditor: $.model.editor !== null && !$.model.editorClosing,
    }),
  Confirmed: ($) => {
    const { deleteTarget, timerPrompt } = $.model;
    const target =
      timerPrompt?._tag === "Discard"
        ? Action.CancelTimer({ id: timerPrompt.id })
        : timerPrompt?._tag === "Limit"
          ? Action.Start({
              ...timerPrompt.target,
              confirmMaximum: true,
            })
          : deleteTarget && Action.Delete(deleteTarget);
    if (
      $.model.busy ||
      $.model.confirmationClosing ||
      !target ||
      (target._tag === "Delete" && $.model.pendingRecords.includes(recordKey(target.kind, target.id)))
    )
      return $.model;
    const command = mutate(target, $.model.route, plannerDate($.model.now, $.model.timeZone));
    return command ? $.evolve({
      busy: true, error: "", confirmationClosing: true,
      editorClosing: target._tag === "Delete" && $.model.confirmationInEditor,
    }).run(command) : $.model;
  },
  TimerSaved: ($) =>
    $.evolve({
      busy: false,
      timerPrompt: null, confirmationClosing: false, confirmationInEditor: false,
      error: "",
    }),
  Saved: ($, { notice, deletedRecord, reference }) => {
    const { taskSource, textTask } = $.model;
    if (reference && taskSource) return $.evolve({
      busy: false, textTask: null, taskSource: null, editorClosing: false, error: "", notice,
      editor: textTask ? $.model.editor : null,
    }).run(insertReference(taskSource, reference));
    const { editorParents, editorClosing } = $.model;
    const next = $.evolve({
      busy: false,
      editorClosing: !editorClosing && $.model.editor !== null,
      deleteTarget: null, confirmationClosing: false, confirmationInEditor: false,
      error: "",
      notice,
      ...(editorClosing ? {
        ...(editorParents.at(-1) ?? { editor: null }),
        editorParents: editorParents.slice(0, -1),
      } : {}),
      autosaves:
        deletedRecord === undefined
          ? $.model.autosaves
          : withoutAutosave($.model.autosaves, recordKey(deletedRecord.kind, deletedRecord.id)),
    });
    const { route, taskPageOrigin } = $.model;
    if (deletedRecord?.kind === "project" && route._tag === "project" && route.params.id === deletedRecord.id)
      return next.run(Router.replace(PlannerRoute, PlannerRoute.projects()).pipe(Command.asNoop));
    return deletedRecord?.kind === "task" && route._tag === "task" && route.params.id === deletedRecord.id
      ? next.run(
          Router.replace(
            PlannerRoute,
            taskPageOrigin?.id === deletedRecord.id ? taskPageOrigin.route : PlannerRoute.dashboard(),
          ).pipe(Command.asNoop),
        )
      : next;
  },
  SaveFailed: ($, { message }) =>
    $.evolve({
      busy: false,
      editorClosing: false,
      confirmationClosing: false,
      error: message,
    }),
} satisfies PlannerUpdates;
