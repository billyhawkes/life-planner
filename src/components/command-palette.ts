import { Clock, Dumbbell, FolderOpen, ListTodo, ReceiptText, Search, Sprout, StickyNote, Upload, Wallet } from "@krak-stack/registry/lucide-effect";
import { HtmlSubscription } from "effect/ui/html";
import { Combobox, Dialog } from "effect/ui/kit";
import { type Editor, recordKey } from "@/lib/editor";
import { formatCalendarDay, plannerDate } from "@/lib/planner-date";
import { AppDef, Message, type PlannerModel } from "@/planner-model";
import { PlannerRoute } from "@/router";
import type { Task } from "@/services/tasks/schema";
import { blockReferenceValue, type Project } from "@/services/timeline/schema";
import {
  ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxInputGroup,
  ComboboxItem, ComboboxList,
} from "./effectcn/combobox";
import { DialogBackdrop, DialogCloseIcon, DialogPopup, DialogTitle, DialogViewport } from "./effectcn/dialog";
import type { PageData } from "./page-data";
import { createEditor } from "./records";
import { sidebarGroups } from "./sidebar";

const creation = [
  { kind: "task", label: "New task", icon: ListTodo, key: "t" },
  { kind: "note", label: "New note", icon: StickyNote, key: "n" },
  { kind: "project", label: "New project", icon: FolderOpen, key: "p" },
  { kind: "habit", label: "New habit", icon: Sprout, key: "h" },
  { kind: "workout", label: "New workout", icon: Dumbbell, key: "w" },
  { kind: "block", label: "New time block", icon: Clock, key: "b" },
] as const;

export const plannerShortcuts = (model: PlannerModel) =>
  HtmlSubscription.shortcuts(model.busy || model.palette || (model.editor && !model.editorClosing) ? [] : [
    { key: "k", mod: true, shift: false, message: Message.OpenPalette({}) },
    ...(model.openMenu ? [] : creation.map(({ kind, key }) => ({
      key, shift: false, message: Message.NewRecord({ kind }),
    }))),
  ]);

const creationDay = (model: PlannerModel, kind: Editor["kind"]) => {
  if (model.palette?.day) return model.palette.day;
  const { route } = model;
  const today = plannerDate(model.now, model.timeZone);
  if (route._tag === "dashboard" && kind === "task") return "";
  if (route._tag === "week") return route.search.week ?? today;
  if (route._tag === "day") return route.search.day ?? today;
  if (route._tag === "calendar" && route.search.month && !today.startsWith(route.search.month))
    return `${route.search.month}-01`;
  return today;
};

export const newRecordEditor = (
  model: PlannerModel, kind: Editor["kind"], projects: readonly Project[], tasks: readonly Task[],
) => {
  const { route } = model;
  const current = route._tag === "project" ? projects.find((p) => p.id === route.params.id && !p.archived) : undefined;
  const project = current ?? projects.find((p) => !p.archived);
  const editor = createEditor(kind, creationDay(model, kind), project?.id);
  if (kind === "task" && current)
    return { ...editor, fields: { ...editor.fields, projectId: current.id } };
  if (kind === "block" && !project) {
    if (!tasks[0]) return undefined;
    return { ...editor, fields: { ...editor.fields, reference: blockReferenceValue("task", tasks[0].id) } };
  }
  return editor;
};

type Entry = {
  value: string;
  label: string;
  icon: typeof ListTodo;
  message: typeof Message.Type;
  key?: string;
  disabled?: boolean;
  keywords?: string;
};

const groupLimit = 30;
const pages = sidebarGroups.flatMap(({ items }) => items.flatMap(({ href, label, icon }) => {
  const route = PlannerRoute.parse(href);
  return route._tag === "Some"
    ? [{ value: href, label, icon, message: Message.Navigate({ route: route.value }) }]
    : [];
}));

export const commandPalette = AppDef.fragment((
  h, palette: NonNullable<PlannerModel["palette"]>, { opts }: PageData,
) => {
  const { day, query, token } = palette;
  const title = token ? "Insert reference" : "Search or create";
  const search = token ? "Search tasks, projects and notes" : "Search actions and resources";
  const { notes, tasks, timeline } = h.queries;
  const actions: Entry[] = creation
    .filter(({ kind }) => !day || (kind !== "note" && kind !== "project"))
    .map(({ kind, label, icon, key }) => ({
      value: `create:${kind}`, label, icon, key,
      keywords: `create add ${kind}`,
      message: Message.NewRecord({ kind }),
      disabled: kind === "block" && !opts.data.projects.some((p) => !p.archived) && !opts.allTasks.length,
    }));
  if (!day) actions.push(
    { value: "account", label: "New account", keywords: "budget create add", icon: Wallet, message: Message.CreateBudget({ kind: "account" }) },
    { value: "statement", label: "Import statement", keywords: "budget", icon: ReceiptText, message: Message.CreateBudget({ kind: "statement" }) },
    { value: "upload", label: "Upload files", keywords: "assets", icon: Upload, message: Message.Navigate({ route: PlannerRoute.assets({ search: { upload: "1" } }) }) },
  );
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const entries = new Map<string, Entry>();
  const items: Array<{ value: string; label: string; group: string; disabled: boolean }> = [];
  let more = false;
  const group = (name: string, rows: readonly Entry[]) => {
    let count = 0;
    for (const row of rows) {
      if (terms.length) {
        const text = `${name} ${row.label} ${row.keywords ?? ""}`.toLowerCase();
        if (!terms.every((term) => text.includes(term))) continue;
      }
      if (count++ === groupLimit) {
        more = true;
        break;
      }
      entries.set(row.value, row);
      items.push({ value: row.value, label: row.label, group: name, disabled: !!row.disabled });
    }
  };
  if (!token) {
    group(day ? `Create for ${formatCalendarDay(day, { dateStyle: "full" })}` : "Actions", actions);
    group("Go to", pages);
  }
  const pick = (kind: "task" | "project" | "note", id: string, label: string) =>
    token ? Message.PickReference({ reference: { kind, id, label } })
      : Message.Navigate({ route: PlannerRoute[kind]({ params: { id } }) });
  group("Tasks", opts.allTasks.map(({ id, title, notes }) => ({
    value: recordKey("task", id), label: title, keywords: notes, icon: ListTodo,
    message: pick("task", id, title),
  })));
  group("Projects", opts.data.projects.map(({ id, name, notes }) => ({
    value: recordKey("project", id), label: name, keywords: notes, icon: FolderOpen,
    message: pick("project", id, name),
  })));
  group("Notes", notes._tag === "Success" ? notes.value.map(({ id, name, description }) => ({
    value: recordKey("note", id), label: name, keywords: description, icon: StickyNote,
    message: pick("note", id, name),
  })) : []);
  const pending = [tasks, timeline, notes].some((q) => q._tag === "Initial");
  const failed = [tasks, timeline, notes].some((q) => q._tag === "Failure");
  return Dialog(h, {
    key: "command-palette",
    props: { open: true },
    onEmit: (event) => event._tag === "RequestedClose" ? Message.ClosePalette() : undefined,
    view: (dialog) => dialog.portal(h.div)?.children(
      DialogBackdrop(h, dialog),
      DialogViewport(h, dialog, { class: "items-start pt-[min(15dvh,8rem)]" }).children(
        DialogPopup(h, dialog, { class: "max-w-xl gap-0 overflow-hidden p-0" }).children(
          DialogTitle(h, dialog, { class: "sr-only" }).children(title),
          Combobox(h, {
            props: { inline: true, open: false, value: null, inputValue: query, items, filter: "none", autoHighlight: true },
            onEmit: (event) => {
              if (event._tag === "RequestedInputValue") return Message.SearchPalette({ query: event.inputValue });
              if (event._tag === "Picked" && typeof event.value === "string") return entries.get(event.value)?.message;
            },
            view: (box) => h.div.class("flex min-h-0 flex-col").children(
              ComboboxInputGroup(h, box, { class: "w-full shrink-0 rounded-none border-0 border-b px-4 pe-12 shadow-none focus-within:ring-0" }).children(
                Search(h, { className: "size-4 text-muted-foreground" }),
                dialog.initialFocus(ComboboxInput(h, box, { class: "h-14 text-base" })
                  .attrs({ "aria-label": search, placeholder: `${search}…` })),
              ),
              ComboboxList(h, box, { class: "max-h-[55dvh] overscroll-contain p-2" }).children(
                box.groups.map(({ key: group = "", items }) =>
                  ComboboxGroup(h, box, { group }).children(
                    ComboboxGroupLabel(h, box, { group }).children(group),
                    items.map(({ value, label }) => {
                      const entry = entries.get(value)!;
                      return ComboboxItem(h, box, { value, class: "min-h-9 cursor-pointer justify-start" })
                        .key(value).attr("aria-label", label).children(
                          entry.icon(h, { className: "size-4 shrink-0 text-muted-foreground" }),
                          h.span.class("truncate").children(label),
                          entry.key && h.kbd.class("ms-auto rounded border px-1.5 text-xs text-muted-foreground")
                            .attr("aria-hidden", "true").children(entry.key.toUpperCase()),
                        );
                    }),
                  )),
              ),
              ComboboxEmpty(h, box).children(pending ? "Searching…" : "No results found."),
              more && h.p.class("border-t px-4 py-2 text-xs text-muted-foreground")
                .children(`Showing the first ${groupLimit} matches per group. Refine your search to see more.`),
              failed && h.p.class("px-4 py-2 text-xs text-muted-foreground").attr("role", "status")
                .children("Some resources could not be loaded."),
            ),
          }),
          DialogCloseIcon(h, dialog),
        ),
      ),
    ) ?? h.span.attr("hidden", ""),
  });
});
