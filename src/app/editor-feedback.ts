import { Tooltip } from "effect/ui/kit";
import { CircleAlert, CloudCheck, LoaderCircle, RefreshCw } from "@krak-stack/registry/lucide-effect";
import { Button } from "@/components/effectcn/button";
import { TooltipPopup, TooltipPositioner } from "@/components/effectcn/tooltip";
import { RecordIcon } from "@/components/record-icon";
import { Action, recordKey } from "./editor-state";
import { AutosaveDraft } from "./autosave";
import { AppDef, Message, type PlannerModel } from "./model";
import { displayedAutosaveStatus } from "./autosave-update";
import { type PageData } from "./page-data";

const autosaveIndicators = {
  waiting: { icon: LoaderCircle, label: "Changes pending…" },
  saving: { icon: LoaderCircle, label: "Saving changes…" },
  invalid: { icon: CircleAlert, label: "Unsaved changes" },
  saved: { icon: CloudCheck, label: "Last save successful" },
};

export const editorFeedback = AppDef.fragment((h, model: PlannerModel, { opts, session }: PageData) => {
  const { timeline } = h.queries;
  const editorSaveError = (key: string, label: string, detail: string, retry?: typeof Message.Type) =>
    Tooltip(h, {
      key,
      props: { open: model.openMenu === key, describesTrigger: true, side: "bottom" },
      onEmit: (event) => {
        if (event._tag === "RequestedOpen") return Message.RequestedOpenPlannerMenu({ key });
        if (event._tag === "RequestedClose") return Message.RequestedClosePlannerMenu({ key });
      },
      view: (tooltip) =>
        h.span.class("inline-flex shrink-0").children(
          Button(h, {
            element: tooltip.trigger(h.button),
            variant: "ghost",
            size: "icon-sm",
            class: "text-destructive",
            props: { type: "button" },
            onPress: retry ?? Message.RequestedOpenPlannerMenu({ key }),
          })
            .attr("aria-label", label)
            .children(retry ? RefreshCw(h) : CircleAlert(h)),
          h.span.class("sr-only").attr("role", "status").children(detail),
          TooltipPositioner(h, tooltip).children(TooltipPopup(h, tooltip).children(detail)),
        ),
    });
  const autosaveIndicator = (kind: AutosaveDraft["kind"], id: string) => {
    const key = recordKey(kind, id);
    const status = displayedAutosaveStatus(model.autosaves[key]);
    if (kind !== "note" && status === "invalid") {
      return editorSaveError(
        `sync:${key}`,
        "Unsaved changes",
        kind === "task" ? "Check the task title and notes." : "Check the project name and notes.",
      );
    }
    if (kind !== "note" && status === "failed") {
      return editorSaveError(
        `sync:${key}`,
        "Retry saving changes",
        "Could not save. Retry saving changes.",
        Message.RetryAutosave({ key }),
      );
    }
    if (status === "failed") {
      return Button(h, {
        variant: "ghost",
        size: "icon-sm",
        class: "text-destructive",
        props: { type: "button" },
        onPress: Message.RetryAutosave({ key }),
      })
        .attrs({ "aria-label": "Retry saving changes", title: "Could not save. Retry saving changes." })
        .children(RefreshCw(h));
    }
    const { icon, label } = autosaveIndicators[status ?? "saved"];
    return h.span
      .class("inline-flex size-7 shrink-0 items-center justify-center text-muted-foreground")
      .attrs({ role: "status", title: label })
      .children(
        h.span
          .class(status === "saving" && "motion-safe:animate-spin", status === "invalid" && "text-destructive")
          .children(icon(h, { size: 16 })),
        h.span.class("sr-only").children(label),
      );
  };
  const noteAutosaveFeedback = (id: string) => {
    switch (displayedAutosaveStatus(model.autosaves[recordKey("note", id)])) {
      case "invalid":
        return h.p.class("text-sm text-destructive").attr("role", "alert").children("Enter a name to save this note.");
      case "failed":
        return h.p.class("text-sm text-destructive").attr("role", "alert").children("Changes could not be saved.");
      default:
        return null;
    }
  };
  const editorTimer = (kind: "task" | "project", id: string, name: string) => {
    const running = session && session.referenceType === kind && session.referenceId === id;
    const label = `${running ? "Stop" : "Start"} timer for ${name}`;
    return Button(h, {
      variant: running ? "secondary" : "ghost",
      size: "icon-sm",
      class: "text-muted-foreground",
      props: { type: "button", disabled: model.busy || timeline._tag !== "Success" },
      onPress: opts.act(
        running
          ? Action.Stop({ id: session.id })
          : Action.Start({
              referenceType: kind,
              referenceId: id,
              confirmMaximum: false,
            }),
      ),
    })
      .attrs({ "aria-label": label, title: label })
      .children(RecordIcon(h, running ? "stop" : "play"));
  };

  return { editorSaveError, autosaveIndicator, noteAutosaveFeedback, editorTimer };
});
export type EditorFeedback = ReturnType<typeof editorFeedback>;
