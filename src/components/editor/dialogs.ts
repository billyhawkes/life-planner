import { AlertDialog } from "effect/ui/kit";
import type { View } from "effect/ui";
import type { NoteQuery } from "@/services/notes/client";
import { taskEditor } from "@/services/tasks/client/editor";
import { projectEditor } from "@/services/timeline/client/project-editor";
import { Alert, AlertTitle } from "@/components/effectcn/alert";
import {
  AlertDialogBackdrop,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogViewport,
} from "@/components/effectcn/alert-dialog";
import { DialogCloseIcon } from "@/components/effectcn/dialog";
import { Button } from "@/components/effectcn/button";
import { modal } from "./modal";
import { commandPalette } from "../command-palette";
import type { ReferenceRequest } from "./reference";
import { editorForm, names } from "@/components/editor";
import { blockFormInstants } from "@/services/timeline/client";
import { blockReferenceValue } from "@/services/timeline/schema";
import { newNoteForm, NoteEditor } from "@/services/notes/client/components/editor";
import { AddWorkoutDialog } from "@/services/workouts/client/components/add-workout-dialog";
import { Action, deleteTargetFor, recordKey } from "@/lib/editor";
import { AppDef, Message, type PlannerModel } from "@/planner-model";
import { type PageData } from "@/components/page-data";
import { type EditorFeedback } from "./feedback";

const editorLayer = AppDef.fragment(
  (h, model: PlannerModel, page: PageData, feedback: EditorFeedback, child?: View.Content<typeof Message.Type, NoteQuery>) => {
    const { opts, projectId } = page;
    const { allTasks, data } = opts;
    const { editorSaveError, autosaveIndicator, noteAutosaveFeedback, editorTimer } = feedback;
    const { textTask } = model;
    const source = model.editor;
    let resolved = source;
    // A reference may activate a query that the source page didn't need.
    let unavailable: string | undefined;
    if (source?.id && (source.kind === "task" || source.kind === "project")) {
      const { id, kind } = source;
      const query = kind === "task" ? h.queries.tasks : h.queries.timeline;
      const task = kind === "task" && allTasks.find((item) => item.id === id);
      const project = kind === "project" && data.projects.find((item) => item.id === id);
      const record = task ? taskEditor(task) : project ? projectEditor(project) : undefined;
      if (record) resolved = { ...source, fields: { ...record.fields, ...source.fields } };
      else if (!source.fields[kind === "task" ? "title" : "name"]) {
        unavailable = query._tag === "Initial" ? `Loading ${kind}…`
          : query._tag === "Failure" ? `Could not load the ${kind}.` : `This ${kind} could not be found.`;
      }
    }
    const editor = resolved;
    const markdownEditor = editor?.kind === "task" || editor?.kind === "note" || editor?.kind === "project";
    const deletableEditor = editor && deleteTargetFor(editor);
    const modalNoteId = editor?.kind === "note" ? editor.id : null;
    const modalTimer =
      !unavailable && editor && editor.id !== null && (editor.kind === "project" || editor.kind === "task")
        ? editorTimer(editor.kind, editor.id, editor.fields[editor.kind === "task" ? "title" : "name"] || editor.kind)
        : undefined;
    const timerPrompt = model.timerPrompt;
    const confirming = model.deleteTarget !== null || timerPrompt !== null;
    const confirmation = AlertDialog(h, {
      key: "delete-confirmation",
      props: { open: confirming && !model.confirmationClosing },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => Message.CloseConfirmation(),
        Settled: ({ open }) => (open ? undefined : Message.ConfirmationExited()),
      },
      view: (dialog) =>
        dialog.portal(h.div)?.children(
          AlertDialogBackdrop(h, dialog),
          AlertDialogViewport(h, dialog).children(
            AlertDialogPopup(h, dialog).children(
              dialog.initialFocus(DialogCloseIcon(h, dialog).attr("disabled", model.busy ? "" : undefined)),
              AlertDialogHeader(h, { class: "pr-8" }).children(
                AlertDialogTitle(h, dialog).children(
                  timerPrompt?._tag === "Discard"
                    ? "Cancel this timer?"
                    : timerPrompt?._tag === "Limit"
                      ? "Time limit reached"
                      : model.deleteTarget?.kind === "project"
                        ? "Delete this project?"
                        : "Delete this item?",
                ),
                AlertDialogDescription(h, dialog).children(
                  timerPrompt?._tag === "Discard"
                    ? "The time tracked in this session won’t be saved."
                    : timerPrompt?._tag === "Limit"
                      ? timerPrompt.message
                      : model.deleteTarget?.kind === "project"
                        ? "This removes the project from active tracking. Its recorded time stays on the timeline."
                        : "This action cannot be undone.",
                ),
              ),
              confirming &&
                model.error &&
                Alert(h, { variant: "destructive" })
                  .attr("role", "alert")
                  .children(AlertTitle(h).children(model.error)),
              AlertDialogFooter(h).children(
                Button(h, {
                  variant: timerPrompt?._tag === "Limit" ? "default" : "destructive",
                  loading: model.busy,
                  onPress: Message.Confirmed(),
                }).children(
                  timerPrompt?._tag === "Discard"
                    ? model.busy
                      ? "Discarding…"
                      : "Discard timer"
                    : timerPrompt?._tag === "Limit"
                      ? model.busy
                        ? "Starting…"
                        : "Start anyway"
                      : model.busy
                        ? "Deleting…"
                        : model.deleteTarget?.kind === "project"
                          ? "Delete project"
                          : "Delete permanently",
                ),
              ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
    });
    const requestReference = ({ text, token }: ReferenceRequest) => Message.ReferenceRequested({
      text, token,
      projectId: editor?.kind === "project" ? editor.id ?? undefined : editor?.fields.projectId,
    });
    const form = () => {
      if (!editor || editor.kind === "note") return null;
      return editorForm(h, {
        ...opts,
        editor: { ...editor, kind: editor.kind },
        tasks: allTasks,
        projects: data.projects.filter((project) =>
          !project.archived ||
          (editor.id !== null && (
            (editor.kind === "block" && blockReferenceValue("project", project.id) === editor.fields.reference) ||
            (editor.kind === "task" && project.id === editor.fields.projectId)
          )),
        ),
        error: confirming || textTask || editor.kind === "task" ? "" : model.error,
        projectSettingsOpen: h.reads.projectSettings.open,
        toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
        changeField: (name, value) => Message.ChangedEditorField({ name, value }),
        requestReference,
        allowTaskCreation: !model.taskSource || !!textTask,
        submit: (fields) => {
          if (editor.kind === "project" && editor.id !== null)
            return Message.SaveProjectSettings({ id: editor.id, fields });
          const values = editor.kind === "block"
            ? blockFormInstants(fields, editor.fields, model.timeZone)
            : editor.kind === "task"
              ? { ...fields, projectId: fields.projectId ?? editor.fields.projectId ?? "" }
              : fields;
          return opts.act(Action.Save({ editor: { ...editor, fields: values } }));
        },
        requestDelete: deletableEditor && !markdownEditor
          ? Message.DeleteRequested({ target: deletableEditor })
          : undefined,
        saveFeedback: editor.kind === "task" && !confirming && !textTask && model.error
          ? editorSaveError("sync:task-dialog", editor.id === null ? "Task not saved" : "Timer not changed", model.error)
          : undefined,
      });
    };
    if (editor?.kind === "workout" && editor.id === null) {
      return {
        workout: AddWorkoutDialog(h, {
          props: { closing: model.editorClosing, busy: model.busy },
          slots: { form: form() },
          onEmit: {
            Close: () => Message.CloseEditor(),
            Exited: () => Message.EditorExited(),
            Imported: () => Message.Saved({ notice: "Workouts imported." }),
          },
        }),
        confirmation,
      };
    }
    return {
      dialog: modal(h, {
        // Keep the parent mounted until its nested dialog finishes exiting.
        open: editor !== null && (!model.editorClosing || model.confirmationInEditor),
        nestedDialogs: [
          model.confirmationInEditor && confirmation,
          !textTask && child,
          !textTask && model.palette?.token && commandPalette(h, model.palette, page),
          textTask && modal(h, {
            key: "task-from-text",
            nestedDialogs: [child, model.palette?.token && commandPalette(h, model.palette, page)],
            title: "Add task",
            hideTitle: true,
            size: "lg",
            open: true,
            busy: model.busy,
            close: Message.CloseTextTask(),
            exited: Message.CloseTextTask(),
            body: () => editorForm(h, {
              ...opts,
              scope: "task-from-text",
              requestReference,
              allowTaskCreation: false,
              editor: { kind: "task", id: null, fields: textTask },
              projects: data.projects.filter((project) => !project.archived),
              tasks: allTasks,
              error: model.error,
              projectSettingsOpen: false,
              toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
              changeField: (name, value) => Message.ChangedTextTaskField({ name, value }),
              submit: (fields) => opts.act(Action.Save({ editor: { kind: "task", id: null, fields } })),
              requestDelete: undefined,
            }),
          }),
        ],
        title: editor ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}` : "",
        close: Message.CloseEditor(),
        exited: Message.EditorExited(),
        busy: model.busy,
        size: markdownEditor ? "lg" : undefined,
        hideTitle: markdownEditor,
        expand:
          !unavailable && !model.editorParents.length && editor?.id &&
          (editor.kind === "note" || editor.kind === "task" || (editor.kind === "project" && projectId !== editor.id))
            ? Message.ExpandEditor({ kind: editor.kind, id: editor.id })
            : undefined,
        remove: !unavailable && markdownEditor && deletableEditor ? Message.DeleteRequested({ target: deletableEditor }) : undefined,
        removeLabel: editor ? `Delete ${names[editor.kind]}` : undefined,
        timer: modalTimer,
        autosave:
          !unavailable && editor && markdownEditor && editor.id !== null ? autosaveIndicator(editor.kind, editor.id) : undefined,
        body: () =>
          unavailable ? h.p.attr("role", "status").children(unavailable) : !editor
            ? null
            : h.div.class("contents").children(
                modalNoteId !== null &&
                  h.div.class("grid gap-3").children(
                    NoteEditor(h, {
                      key: modalNoteId,
                      props: {
                        id: modalNoteId,
                        busy: model.busy,
                        draft: model.autosaves[recordKey("note", modalNoteId)]?.fields ?? {},
                      },
                      onEmit: {
                        Changed: ({ fields }) => Message.ChangedNote({ id: modalNoteId, fields }),
                        ReferenceRequested: requestReference,
                        Save: () => undefined,
                      },
                    }),
                    noteAutosaveFeedback(modalNoteId),
                  ),
                modalNoteId === null &&
                  (editor.kind === "note"
                    ? newNoteForm(h, {
                        fields: editor.fields,
                        busy: model.busy,
                        error: textTask ? "" : model.error,
                        requestReference,
                        changeField: (name, value) => Message.ChangedEditorField({ name, value }),
                        submit: (fields) => opts.act(Action.Save({ editor: { ...editor, fields } })),
                      })
                    : h.div.class("grid gap-3").children(form())),
              ),
      }),
      confirmation: !model.confirmationInEditor && confirmation,
    };
  },
);

export const editorDialogs = AppDef.fragment(
  (h, model: PlannerModel, page: PageData, feedback: EditorFeedback) => {
    const active = editorLayer(h, model, page, feedback);
    if (active.workout) return [active.workout, active.confirmation];
    let dialog = active.dialog;
    for (const parent of [...model.editorParents].reverse()) {
      dialog = editorLayer(h, {
        ...model, ...parent, editorClosing: false, palette: null, confirmationInEditor: false,
        timerPrompt: null, deleteTarget: null,
      }, page, feedback, dialog).dialog ?? dialog;
    }
    return [dialog, active.confirmation];
  },
);
