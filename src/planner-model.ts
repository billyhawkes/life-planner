import { ProjectSettings } from "@/services/projects/client/project-settings";
import { BudgetIntake } from "@/services/budgets/client/intake";
import { BudgetCreateKind } from "@/services/budgets/client";
import { workoutScheduleFor } from "@/services/workouts/client/queries";
import { type Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { PlannerDay, plannerDate } from "@/lib/planner-date";
import { TimelineQuery } from "@/services/timeline/client";
import { TimerTarget } from "@/services/timeline/schema";
import { TaskQuery } from "@/services/tasks/client";
import { NoteQuery } from "@/services/notes/client";
import { HabitQuery } from "@/services/habits/client";
import { WorkoutQuery } from "@/services/workouts/client";
import { PlannerRoute } from "@/router";
import { newNoteId } from "@/routes/notes/route";
import { habitScheduleFor, timelineScope } from "@/lib/planner-data";
import { Action, DeleteTarget, Editor } from "@/lib/editor";
import { PlannerTheme } from "@/lib/theme";
import { Reference, ReferenceRequest } from "@/components/editor/reference";

export const AutosaveDraft = Schema.Struct({
  kind: Schema.Literals(["task", "note", "project"]),
  id: Schema.String,
  fields: Schema.Record(Schema.String, Schema.String),
  revision: Schema.Finite,
  status: Schema.Literals(["waiting", "saving", "failed", "invalid"]),
  waitingError: Schema.optional(Schema.Literals(["failed", "invalid"])),
});
export type AutosaveDraft = typeof AutosaveDraft.Type;

const autosaveResult = {
  key: Schema.String,
  revision: Schema.Finite,
  failed: Schema.Boolean,
  fields: AutosaveDraft.fields.fields,
};
export const timedAutosaveResult = { ...autosaveResult, startedAt: Schema.Finite };

export const Message = UiSchema.TaggedEnum({
  RequestedRetry: { source: Schema.Literals(["timeline", "habits", "workouts", "notes"]) },
  RequestedTaskRetry: {},
  Routed: { route: PlannerRoute },
  OpenPalette: { day: Schema.optionalKey(PlannerDay) },
  SearchPalette: { query: Schema.String },
  ClosePalette: {},
  Navigate: { route: PlannerRoute },
  NewRecord: { kind: Editor.fields.kind },
  ReferenceRequested: { ...ReferenceRequest.fields, projectId: Schema.optional(Schema.String) },
  PickReference: { reference: Reference },
  OpenReference: { reference: Reference },
  ReferenceFailed: {},
  CloseTextTask: {},
  ChangedTextTaskField: { name: Schema.String, value: Schema.String },
  Edit: { editor: Editor, taskSource: Schema.optionalKey(Schema.String) },
  OpenNote: { id: Schema.String },
  OpenRecordPage: { kind: Schema.Literals(["task", "project"]), id: Schema.String },
  NoteCreated: { id: Schema.String },
  NoteDeleted: { id: Schema.String },
  CreateBudget: { kind: BudgetCreateKind },
  CloseAssetUpload: {},
  ChangedEditorField: { name: Schema.String, value: Schema.String },
  ChangedTaskPageField: { id: Schema.String, name: Schema.String, value: Schema.String },
  ChangedProjectPageField: { id: Schema.String, name: Schema.String, value: Schema.String },
  ChangedNote: { id: Schema.String, fields: Schema.Record(Schema.String, Schema.String) },
  AutosaveDue: { key: Schema.String, revision: Schema.Finite, startedAt: Schema.Finite },
  AutosaveResponded: timedAutosaveResult,
  AutosaveSettled: autosaveResult,
  RetryAutosave: { key: Schema.String },
  ToggledProjectSettings: { open: Schema.Boolean },
  SaveProjectSettings: { id: Schema.String, fields: Editor.fields.fields },
  ProjectSettingsSaved: { id: Schema.String },
  CloseEditor: {},
  ExpandEditor: { kind: Schema.Literals(["task", "project", "note"]), id: Schema.String },
  EditorExited: {},
  CloseConfirmation: {},
  ConfirmationExited: {},
  Acted: { action: Action },
  RecordSettled: { key: Schema.String, error: Schema.optional(Schema.String) },
  Confirmed: {},
  DeleteRequested: { target: DeleteTarget },
  TimerCancelRequested: { id: Schema.String },
  TimerLimitReached: { target: TimerTarget, message: Schema.String },
  TimerSaved: {},
  Saved: { notice: Schema.String, deletedRecord: Schema.optionalKey(DeleteTarget), reference: Schema.optionalKey(Reference) },
  BudgetImported: { notice: Schema.String },
  SaveFailed: { message: Schema.String },
  Tick: { now: Schema.Finite },
  ChangedTheme: { theme: PlannerTheme },
  RequestedOpenPlannerMenu: { key: Schema.String },
  RequestedClosePlannerMenu: { key: Schema.String },
});

export const TimerPrompt = UiSchema.TaggedEnum({
  Discard: { id: Schema.String },
  Limit: { target: TimerTarget, message: Schema.String },
});

const plannerReads = {
  projectSettings: ProjectSettings,
  budget: BudgetIntake,
};

export const AppDef = Html.component({
  name: "LifePlanner",
  reads: plannerReads,
  restore: false,
  props: Schema.Struct({
    route: PlannerRoute,
    theme: Schema.optional(PlannerTheme),
    now: Schema.Finite,
    timeZone: Schema.String,
  }),
  model: Schema.Struct({
    route: PlannerRoute,
    editor: Schema.NullOr(Editor),
    editorParents: Schema.Array(Schema.Struct({
      editor: Editor,
      textTask: Schema.NullOr(Editor.fields.fields),
      taskSource: Schema.NullOr(Schema.String),
      error: Schema.String,
    })),
    textTask: Schema.NullOr(Editor.fields.fields),
    taskSource: Schema.NullOr(Schema.String),
    editorClosing: Schema.Boolean,
    taskPageOrigin: Schema.NullOr(Schema.Struct({ id: Schema.String, route: PlannerRoute })),
    autosaves: Schema.Record(Schema.String, AutosaveDraft),
    autosaveRevision: Schema.Finite,
    deleteTarget: Schema.NullOr(DeleteTarget),
    timerPrompt: Schema.NullOr(TimerPrompt),
    confirmationClosing: Schema.Boolean,
    confirmationInEditor: Schema.Boolean,
    busy: Schema.Boolean,
    pendingRecords: Schema.Array(Schema.String),
    recordError: Schema.String,
    error: Schema.String,
    notice: Schema.String,
    now: Schema.Finite,
    timeZone: Schema.String,
    openMenu: Schema.NullOr(Schema.String),
    palette: Schema.NullOr(Schema.Struct({ query: Schema.String, day: Schema.optionalKey(PlannerDay), token: Schema.optionalKey(Schema.String) })),
    theme: PlannerTheme,
  }).annotate({ identifier: "LifePlannerModel" }),
  message: Message,
  queries: {
    notes: {
      query: NoteQuery,
      restore: false,
      args: ({ model }) =>
        model.palette || model.route._tag === "dashboard" || (model.route._tag === "note" && model.route.params.id !== newNoteId)
          ? {}
          : undefined,
    },
    tasks: {
      query: TaskQuery,
      restore: false,
      args: ({ model }) =>
        !model.palette && model.editor?.kind !== "block" && model.editor?.kind !== "task" &&
        !model.editorParents.some(({ editor }) => editor.kind === "task") &&
        ["workouts", "budgets", "budgetImport", "assets", "notes", "note", "projects"].includes(model.route._tag)
          ? undefined
          : {},
    },
    timeline: {
      query: TimelineQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => ({ scope: timelineScope(model.route) }),
    },
    habits: {
      query: HabitQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => habitScheduleFor(model.route, plannerDate(model.now, model.timeZone)),
    },
    workouts: {
      query: WorkoutQuery,
      dropPrevious: true,
      restore: false,
      args: ({ model }) => workoutScheduleFor(model.route, plannerDate(model.now, model.timeZone)),
    },
  },
});
export type PlannerModel = typeof AppDef.model.Type;

// Each module handles a subset of messages. AppDef.make checks the combined
// handlers for exhaustiveness and infers their command requirements.
type PlannerStep<R = never> = Component.Step<PlannerModel, typeof Message.Type, never, R>;
export type PlannerUpdates = {
  [Event in typeof Message.Type as Event["_tag"]]?: ($: PlannerStep & { readonly reads: Component.SharedValues<typeof plannerReads> }, message: Event) => PlannerModel | PlannerStep<unknown>;
};
