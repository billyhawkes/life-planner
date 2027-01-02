import { FolderOpen, Inbox, StickyNote } from "@krak-stack/registry/lucide-effect";
import { Button } from "@/components/effectcn/button";
import { panel } from "@/components/panel";
import { addRecord, createEditor, recordListSkeleton } from "@/components/records";
import { DashboardView } from "./view";
import { AppDef, Message } from "@/planner-model";
import { type PageData } from "@/components/page-data";

export const dashboardPage = AppDef.fragment(
  (h, now: number, { day, opts, taskError, timelineError, loading }: PageData) => {
    const { notes: noteResult, tasks: taskResult, timeline } = h.queries;
    const notesPanel =
      panel(
        h,
        "Notes",
        noteResult._tag === "Success"
          ? noteResult.value.length > 0
            ? h.ul.class("grid gap-1").children(
                noteResult.value.slice(0, 5).map(({ id, name }) =>
                  h.li
                    .key(id)
                    .class("min-w-0")
                    .children(
                      Button(h, {
                        variant: "ghost",
                        class: "w-full min-w-0 justify-start px-2",
                        onPress: opts.edit({ kind: "note", id, fields: {} }),
                      }).children(h.span.class("truncate").children(name)),
                    ),
                ),
              )
            : h.p.class("text-sm text-muted-foreground").children("No notes yet.")
          : loading(
              "dashboard-notes",
              "Loading notes…",
              noteResult._tag === "Failure"
                ? { message: "Could not load notes.", retry: Message.RequestedRetry({ source: "notes" }) }
                : undefined,
            ),
        {
          icon: StickyNote,
          action: addRecord(h, opts, createEditor("note", ""), "Add note"),
        },
      );
    return DashboardView(h, day, now, opts, {
      tasksReady: taskResult._tag === "Success",
      inbox:
        taskResult._tag === "Success"
          ? undefined
          : panel(
              h,
              "Inbox",
              taskError
                ? loading("inbox", "Loading tasks…", taskError)
                : recordListSkeleton(h, { label: "Loading tasks…", variant: "task" }),
              { icon: Inbox },
            ),
      projects:
        timeline._tag === "Success"
          ? undefined
          : panel(
              h,
              "Projects",
              timelineError
                ? loading("projects", "Loading projects…", timelineError)
                : recordListSkeleton(h, { label: "Loading projects…", variant: "project" }),
              { icon: FolderOpen },
            ),
      notes: notesPanel,
    });
  },
);
