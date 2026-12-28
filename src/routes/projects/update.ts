import { Command } from "effect/ui";
import { UpdateProject } from "@/services/timeline/client";
import { decodeProjectSettings, TimelineError } from "@/services/timeline/schema";
import { Message, type PlannerUpdates } from "@/app/model";

export const projectUpdates = {
  ToggledProjectSettings: ($, { open }) => $.evolve({ projectSettingsOpen: open }),
  SaveProjectSettings: ($, { id, fields }) => {
    const { editor, busy, editorClosing, projectSettingsOpen, route } = $.model;
    const inDialog = editor?.kind === "project" && editor.id === id && !editorClosing;
    const onPage = route._tag === "project" && route.params.id === id && (!editor || editorClosing);
    if (busy || !projectSettingsOpen || (!inDialog && !onPage)) return $.model;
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
    return $.evolve({
      busy: false,
      error: "",
      ...(route._tag === "project" && route.params.id === id && !editor ? { projectPageSettings: {} } : {}),
    });
  },
} satisfies PlannerUpdates;
