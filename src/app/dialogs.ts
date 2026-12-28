import { AlertDialog } from "effect/ui/kit";
import { Download } from "@krak-stack/registry/lucide-effect";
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
import { editorForm, modal, names } from "@/components/editor";
import { blockFormInstants } from "@/services/timeline/client";
import { blockReferenceValue } from "@/services/timeline/schema";
import { newNoteForm, NoteEditor } from "@/routes/notes/editor";
import { WorkoutsImport } from "@/services/workouts/client/import-form";
import { Action, deleteTargetFor, recordKey } from "./editor-state";
import { AppDef, Message, type PlannerModel } from "./model";
import { type PageData } from "./page-data";
import { type EditorFeedback } from "./editor-feedback";

export const editorDialogs = AppDef.fragment(
  (h, model: PlannerModel, { opts, projectId }: PageData, feedback: EditorFeedback) => {
    const { allTasks, data } = opts;
    const { editorSaveError, autosaveIndicator, noteAutosaveFeedback, editorTimer } = feedback;
    const { editor } = model;
    const markdownEditor = editor?.kind === "task" || editor?.kind === "note" || editor?.kind === "project";
    const deletableEditor = editor && deleteTargetFor(editor);
    const modalNoteId = editor?.kind === "note" ? editor.id : null;
    const modalTimer =
      editor && editor.id !== null && (editor.kind === "project" || editor.kind === "task")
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
    return [
      modal(h, {
        // Keep the parent mounted until its nested dialog finishes exiting.
        open: editor !== null && (!model.editorClosing || model.confirmationInEditor || model.workoutImport !== null),
        nestedDialogs: [
          model.confirmationInEditor && confirmation,
          model.workoutImport !== null &&
            modal(h, {
              key: "workout-import",
              title: "Import Apple Health",
              open: model.workoutImport === "open",
              close: Message.ToggleWorkoutImport({ open: false }),
              exited: Message.WorkoutImportExited(),
              busy: model.workoutImportBusy,
              body: () =>
                WorkoutsImport(h, {
                  props: {},
                  onEmit: {
                    Back: () => Message.ToggleWorkoutImport({ open: false }),
                    Imported: () => Message.Saved({ notice: "Workouts imported." }),
                    BusyChanged: ({ busy }) => Message.WorkoutImportBusy({ busy }),
                  },
                }),
            }),
        ],
        title: editor ? `${editor.id ? "Edit" : "Add"} ${names[editor.kind]}` : "",
        close: Message.CloseEditor(),
        exited: Message.EditorExited(),
        busy: model.busy || model.workoutImportBusy,
        size: markdownEditor ? "lg" : undefined,
        hideTitle: markdownEditor,
        expand:
          editor?.id &&
          (editor.kind === "note" || editor.kind === "task" || (editor.kind === "project" && projectId !== editor.id))
            ? Message.ExpandEditor({ kind: editor.kind, id: editor.id })
            : undefined,
        remove: markdownEditor && deletableEditor ? Message.DeleteRequested({ target: deletableEditor }) : undefined,
        removeLabel: editor ? `Delete ${names[editor.kind]}` : undefined,
        timer: modalTimer,
        autosave:
          editor && markdownEditor && editor.id !== null ? autosaveIndicator(editor.kind, editor.id) : undefined,
        body: () =>
          !editor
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
                      onEmit: (event) =>
                        event._tag === "Changed"
                          ? Message.ChangedNote({ id: modalNoteId, fields: event.fields })
                          : undefined,
                    }),
                    noteAutosaveFeedback(modalNoteId),
                  ),
                modalNoteId === null &&
                  (editor.kind === "note"
                    ? newNoteForm(h, {
                        fields: editor.fields,
                        busy: model.busy,
                        error: model.error,
                        changeField: (name, value) => Message.ChangedEditorField({ name, value }),
                        submit: (fields) => opts.act(Action.Save({ editor: { ...editor, fields } })),
                      })
                    : h.div.class("grid gap-3").children(
                        editor.kind === "workout" &&
                          editor.id === null &&
                          Button(h, {
                            variant: "outline",
                            props: { disabled: model.busy },
                            onPress: Message.ToggleWorkoutImport({ open: true }),
                          })
                            .class("justify-self-start")
                            .children(Download(h), "Import Apple Health"),
                        editorForm(h, {
                          editor: { ...editor, kind: editor.kind },
                          timeZone: model.timeZone,
                          tasks: allTasks,
                          projects: data.projects.filter(
                            (project) =>
                              !project.archived ||
                              (editor.id !== null &&
                                ((editor.kind === "block" &&
                                  blockReferenceValue("project", project.id) === editor.fields.reference) ||
                                  (editor.kind === "task" && project.id === editor.fields.projectId))),
                          ),
                          busy: model.busy,
                          error: confirming || editor.kind === "task" ? "" : model.error,
                          projectSettingsOpen: model.projectSettingsOpen,
                          toggleProjectSettings: (open) => Message.ToggledProjectSettings({ open }),
                          openMenu: model.openMenu,
                          menuOpened: opts.menuOpened,
                          menuClosed: opts.menuClosed,
                          changeField: (name, value) => Message.ChangedEditorField({ name, value }),
                          submit: (fields) =>
                            editor.kind === "project" && editor.id !== null
                              ? Message.SaveProjectSettings({ id: editor.id, fields })
                              : opts.act(
                                  Action.Save({
                                    editor: {
                                      ...editor,
                                      fields:
                                        editor.kind === "block"
                                          ? blockFormInstants(fields, editor.fields, model.timeZone)
                                          : editor.kind === "task"
                                            ? {
                                                ...fields,
                                                projectId: fields.projectId ?? editor.fields.projectId ?? "",
                                              }
                                            : fields,
                                    },
                                  }),
                                ),
                          requestDelete:
                            deletableEditor && !markdownEditor
                              ? Message.DeleteRequested({ target: deletableEditor })
                              : undefined,
                          saveFeedback:
                            editor.kind === "task" && !confirming && model.error
                              ? editorSaveError(
                                  "sync:task-dialog",
                                  editor.id === null ? "Task not saved" : "Timer not changed",
                                  model.error,
                                )
                              : undefined,
                        }),
                      )),
              ),
      }),
      !model.confirmationInEditor && confirmation,
    ];
  },
);
