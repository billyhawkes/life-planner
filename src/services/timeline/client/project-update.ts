import { ProjectSettings } from "@/services/timeline/client/project-settings";
import { Command } from "effect/ui";
import { UpdateProject } from "@/services/timeline/client";
import { decodeProjectSettings, TimelineError } from "@/services/timeline/schema";
import { Message, type PlannerModel, type PlannerUpdates } from "@/planner-model";
import type { PlannerRoute } from "@/router";
import { isProjectDetail } from "./project-editor";

export const projectSettingsOnRoute = (route: PlannerRoute, { editor, editorClosing }: PlannerModel) => {
  if (route._tag !== "project" || editor?.kind !== "project" || editor.id !== route.params.id || editorClosing)
    return { _tag: "Reset" } as const;
  return {
    _tag: "Expanded" as const,
    fields: Object.fromEntries(Object.entries(editor.fields).filter(([name]) => !isProjectDetail(name))),
  };
};

export const projectUpdates = {
  ToggledProjectSettings: ($, message) => $.send(ProjectSettings, message),
  SaveProjectSettings: ($, { id, fields }) => {
    const { editor, busy, editorClosing, route } = $.model;
    const inDialog = editor?.kind === "project" && editor.id === id && !editorClosing;
    const onPage = route._tag === "project" && route.params.id === id && (!editor || editorClosing);
    if (busy || !$.reads.projectSettings.open || (!inDialog && !onPage)) return $.model;
    const payload = decodeProjectSettings(fields);
    if (payload._tag === "None") return $.evolve({ error: "Check the additional settings and try again." });
    return $.evolve({ busy: true, error: "" }).run(
      UpdateProject.make({ params: { id }, payload: payload.value }).pipe(
        Command.match({
          onSuccess: () => Message.ProjectSettingsSaved({ id }),
          onFailure: (error) =>
            Message.SaveFailed({
              message: error instanceof TimelineError ? error.message : "Could not save project settings. Try again.",
            }),
        }),
      ),
    );
  },
  ProjectSettingsSaved: ($, { id }) => {
    const { route, editor } = $.model;
    const next = $.evolve({ busy: false, error: "" });
    return route._tag === "project" && route.params.id === id && !editor
      ? next.send(ProjectSettings, { _tag: "Saved" })
      : next;
  },
} satisfies PlannerUpdates;
