import { taskEditor } from "@/services/tasks/client/editor";
import { Inbox, ListTodo } from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import { type Task } from "@/services/tasks/schema";
import { panel } from "@/components/panel";
import { addRecord, createEditor, emptyRecords, recordItem, type Options, type RecordRowSize } from "@/components/records";

export const taskList = <Msg>(
  h: Html.H<Msg>,
  items: readonly Task[],
  options: Options<Msg>,
  size: RecordRowSize,
  inProject = false,
) =>
  h.ul
    .class(size !== "small" && "divide-y")
    .attr("data-slot", "task-list")
    .children(
      items.map((task) =>
        h.li.key(task.id).children(recordItem(h, options, {
          variant: "task",
          id: task.id,
          name: task.title,
          project: inProject ? undefined : options.data.projects.find((project) => project.id === task.projectId),
          date: inProject ? task.date : null,
          status: task.status,
          type: task.type,
          editor: taskEditor(task),
          notes: size === "small" ? "" : task.notes,
          size,
          drag: size === "small" ? { kind: "task", id: task.id } : undefined,
        })),
      ),
    );

export const taskPanel = <Msg>(
  h: Html.H<Msg>,
  items: readonly Task[],
  options: Options<Msg>,
  { date, projectId, archived = false }: {
    date?: string;
    projectId?: string;
    archived?: boolean;
  } = {},
) => {
  const inbox = date === undefined && projectId === undefined;
  const title = inbox ? "Inbox" : "Tasks";
  const editor = createEditor("task", date ?? "");
  const add = addRecord(
    h,
    options,
    { ...editor, fields: { ...editor.fields, projectId: projectId ?? "" } },
    "Add task",
    { primary: items.length === 0 },
  );
  return panel(
    h,
    title,
    items.length > 0
      ? taskList(h, items, options, "large", projectId !== undefined)
      : emptyRecords(h, {
           icon: inbox ? "inbox" : "calendar",
           title: inbox ? "Your inbox is empty" : projectId ? "No project tasks yet" : "No tasks scheduled",
          description: inbox
            ? "Capture a task now and schedule it later."
             : projectId
              ? "Tasks linked to this project will appear here."
              : "Add a task to plan what you’ll do on this day.",
          action: archived ? undefined : add,
        }),
    {
      icon: inbox ? Inbox : ListTodo,
      action: items.length > 0 && !archived ? add : undefined,
      slot: date === undefined ? undefined : "today-records",
    },
  );
};

export const inProgressTaskPanel = <Msg>(h: Html.H<Msg>, options: Options<Msg>) => {
  const active = options.data.tasks.filter((task) =>
    task.status === "in-progress" && (task.date !== null || task.projectId !== null));
  return active.length > 0
    ? panel(h, "In progress", taskList(h, active, options, "large"), { icon: ListTodo })
    : null;
};
