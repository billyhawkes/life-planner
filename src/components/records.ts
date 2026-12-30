import {
  Button as KitButton,
  Checkbox,
  ContextMenu,
  Menu,
  Progress,
  Sortable,
} from "effect/ui/kit";
import { DateTime, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import { CircleCheck, Clock, Command as CommandIcon, Dumbbell, FolderOpen, Inbox, ListTodo, ReceiptText, Sprout, StickyNote, Upload, Wallet } from "@krak-stack/registry/lucide-effect";
import { Badge } from "@/components/effectcn/badge";
import { Button, buttonVariants } from "@/components/effectcn/button";
import {
  CheckboxIndicator,
  CheckboxRoot,
} from "@/components/effectcn/checkbox";
import {
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuPositioner,
} from "@/components/effectcn/context-menu";
import {
  MenuGroup,
  MenuItem,
  MenuLabel,
  MenuLinkItem,
  MenuPopup,
  MenuPositioner,
  MenuSeparator,
  MenuTrigger,
} from "@/components/effectcn/menu";
import {
  ProgressIndicator,
  ProgressRoot,
  ProgressTrack,
} from "@/components/effectcn/progress";
import { Skeleton } from "@/components/effectcn/skeleton";
import { descriptionPreview } from "./rich-text-description";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { cn } from "@/lib/cn";
import { blockReferenceValue, defaultProjectColor, defaultProjectIcon, type Project } from "@/services/timeline/schema";
import { taskTypes, type Task } from "@/services/tasks/schema";
import { statusLabels } from "@/lib/status";
import type { PlannerData } from "@/app/view-data";
import {
  blockMinutes,
  duration,
  weeklyMinutes,
} from "@/services/timeline/helpers";
import { formatNumber } from "@/services/workouts/helpers";
import { workoutActivityIcon } from "./workout-icon";
import { defaultWorkoutActivity, workoutActivity } from "@/services/workouts/activities";
import {
  Action,
  deleteTargetFor,
  recordKey,
  taskEditor,
  type DeleteTarget,
  type Editor,
} from "@/app/editor-state";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import { LucideIconView, RecordIcon, taskTypeIcons } from "./record-icon";
import { StatusSelect } from "./status-select";
import { panel } from "./panel";
import { formatCalendarDay, inLocalZone, instantMillis, PlannerDay } from "@/lib/planner-date";
import { TrackRecordDrag } from "./record-dnd";

type Day = PlannerData["days"][number];
export type Options<Msg> = {
  data: PlannerData;
  allTasks: readonly Task[];
  timeZone: string;
  busy: boolean;
  edit: (editor: Editor) => Msg;
  remove: (target: DeleteTarget) => Msg;
  act: (action: Action) => Msg;
  pendingRecords: readonly string[];
  openMenu: string | null;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
};

export const createEditor = (
  kind: Editor["kind"],
  day: string,
  projectId = "",
): Editor => ({
  kind,
  id: null,
  fields: {
    task: { title: "", date: day, projectId: "" },
    note: {},
    habit: { icon: DEFAULT_HABIT_ICON, startDate: day },
    project: {
      status: "todo",
      icon: defaultProjectIcon,
      goalType: "minimum",
      goalMinutes: "0",
      weeklyGoalMinutes: "0",
      color: defaultProjectColor,
    },
    workout: {
      activityType: defaultWorkoutActivity.label,
      status: "planned",
      startDate: `${day}T08:00`,
      minutes: "30",
      seconds: "0",
      indoor: "false",
    },
    block: { reference: blockReferenceValue("project", projectId), startTime: `${day}T09:00`, endTime: `${day}T10:00` },
  }[kind],
});

const createItems = [
  { value: "task", label: "Task", icon: ListTodo },
  { value: "note", label: "Note", icon: StickyNote },
  { value: "workout", label: "Workout", icon: Dumbbell },
  { value: "habit", label: "Habit", icon: Sprout },
  { value: "project", label: "Project", icon: FolderOpen },
  { value: "block", label: "Time", icon: Clock },
] as const;

const budgetItems = [
  { value: "statement", label: "Statement", icon: ReceiptText },
  { value: "account", label: "Account", icon: Wallet },
] as const;

type CreateGroup = "planner" | "budgets" | "assets";

export const headerCreateMenuKey = "create:header";

export const CreateMenu = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  day: string,
  {
    dashboard = false,
    dayScoped = false,
    projectId,
    budgetAction,
    assetUploadHref,
  }: {
    dashboard?: boolean;
    dayScoped?: boolean;
    projectId?: string | undefined;
    budgetAction?: (value: (typeof budgetItems)[number]["value"]) => Msg;
    assetUploadHref?: string;
  } = {},
) => {
  const key = dayScoped ? `create:day:${day}` : headerCreateMenuKey;
  const menuLabel = dayScoped
    ? `Create for ${formatCalendarDay(day, {
        dateStyle: "full",
      })}`
    : "Create an item";
  const activeProjects = options.data.projects.filter((project) => !project.archived);
  const activeProject = activeProjects.find(({ id }) => id === projectId) ?? activeProjects[0];
  const plannerItems = createItems
    .filter(({ value }) => !dayScoped || (value !== "project" && value !== "note"))
    .map((item) => ({
      ...item,
      disabled: item.value === "block" && !activeProject && options.allTasks.length === 0,
    }));
  const showBudgets = !dayScoped && budgetAction !== undefined;
  const uploadItem = { value: "asset-upload", label: "Upload files", icon: Upload };
  const showAssets = !dayScoped && assetUploadHref !== undefined;
  const groupOrder: readonly CreateGroup[] = ["planner", "budgets", "assets"];
  const groups = {
    planner: { label: "Planner", items: plannerItems },
    budgets: { label: "Budgets", items: showBudgets ? budgetItems : [] },
    assets: { label: "Assets", items: showAssets ? [uploadItem] : [] },
  };
  const visibleGroups = groupOrder.filter((group) => groups[group].items.length > 0);
  const items = visibleGroups.flatMap((group) =>
    groups[group].items.map(({ icon: _icon, ...item }) => item),
  );
  return Menu(h, {
    key,
    props: {
      open: options.openMenu === key,
       items,
      disabled: options.busy,
      align: "end",
    },
    onEmit: (event) => {
      switch (event._tag) {
        case "RequestedOpen":
          return options.menuOpened(key);
        case "RequestedClose":
          return options.menuClosed(key);
        case "Picked": {
          if (event.value === uploadItem.value) return options.menuClosed(key);
          const item = plannerItems.find(({ value }) => value === event.value);
          if (item && !item.disabled) {
            const editor = createEditor(
              item.value,
              dashboard && !dayScoped && item.value === "task" ? "" : day,
              activeProject?.id,
            );
            if (item.value === "task" && !dayScoped && projectId)
              return options.edit({ ...editor, fields: { ...editor.fields, projectId } });
            return options.edit(editor);
          }
          const budgetItem = showBudgets && budgetItems.find(({ value }) => value === event.value);
          if (budgetItem) return budgetAction(budgetItem.value);
        }
      }
    },
    view: (menu) => {
      return h.div.children(
        MenuTrigger(h, menu, {
          variant: dayScoped ? "ghost" : "default",
          size: dayScoped ? "icon-sm" : undefined,
           class: dayScoped ? undefined : "max-md:w-8.5 max-md:px-0",
        })
          .attr("aria-label", dayScoped ? menuLabel : undefined)
          .attr("aria-keyshortcuts", dayScoped ? undefined : "Meta+K Control+K")
          .children(
            RecordIcon(h, "plus"),
            !dayScoped &&
               h.span.class("max-md:sr-only").children("Create"),
            !dayScoped && h.kbd
               .class("ms-0.5 hidden h-3.5 items-center gap-0.5 rounded-sm bg-primary-foreground px-1 font-sans text-[9px] leading-none font-medium text-primary md:inline-flex")
              .attr("aria-hidden", "true")
              .children(CommandIcon(h, { className: "size-2!" }), "K"),
          ),
        MenuPositioner(h, menu).children(
          MenuPopup(h, menu)
            .attr("aria-label", menuLabel)
             .children(visibleGroups.map((group, index) => {
               const { label, items } = groups[group];
               const entries = items.map(({ value, label, icon }) =>
                 (group === "assets" && assetUploadHref !== undefined
                   ? MenuLinkItem(h, menu, { value, href: assetUploadHref, closeOnClick: true })
                   : MenuItem(h, menu, { value })
                 ).key(value).children(icon(h), label),
               );
               return dayScoped ? entries : [
                 index > 0 && MenuSeparator(h, menu),
                 MenuGroup(h, menu, { group }).key(group).children(
                   MenuLabel(h, menu, { group }).children(label),
                   entries,
                 ),
               ];
             }).flat()),
        ),
      );
    },
  });
};

type RecordRowSize = "small" | "large";
const rowClass = (size: RecordRowSize) =>
  cn(
    "relative isolate flex min-w-0 items-center",
    size === "small"
      ? "min-h-11 gap-1.5 px-2 py-1 text-xs pointer-fine:min-h-8"
      : "min-h-12 gap-2 rounded-md px-3 py-2 text-sm",
  );
const checkboxSize = { small: "size-5", large: "size-6" };
const compactLeadingWidth = "w-5.5";
const checkboxSlotClass = "grid w-7 shrink-0 place-items-center self-stretch";

export const recordListSkeleton = <Msg>(
  h: Html.H<Msg>,
  { label, variant, size = "large" }: {
    label: string;
    variant: "task" | "project";
    size?: RecordRowSize;
  },
) =>
  h.div.children(
    h.p.class("sr-only").attr("role", "status").children(label),
    h.ul.class(size === "large" && "divide-y").attrs({
      "aria-busy": "true",
      "aria-hidden": "true",
    }).children(
      ["w-32", "w-24", "w-40"].map((width) =>
        h.li.class(rowClass(size)).children(
          variant === "task" && h.span.class(cn(checkboxSlotClass, size === "small" && compactLeadingWidth))
            .children(Skeleton(h, { class: checkboxSize[size] })),
          h.span.class("min-w-0 flex-1")
            .children(Skeleton(h, { shape: "text", class: cn(width, "max-w-full") })),
          variant === "project" && Skeleton(h, { class: "h-8 w-8" }),
        ),
      ),
    ),
  );

const checkboxOnlyClass = cn(
  checkboxSlotClass,
  "pointer-events-none relative z-2 [&>[role=checkbox]]:pointer-events-auto",
);
const editClass =
  "flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-x-2 text-start after:absolute after:inset-0 after:z-1 after:content-['']";
const roundedEditFocusClass =
  "after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring";
const compactEditFocusClass =
  "focus-visible:outline-hidden focus-visible:after:border-2 focus-visible:after:border-ring";
const notesClass = "mt-1 block truncate text-sm text-muted-foreground";

const completionCheckbox = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  key: string,
  label: string,
  checked: boolean,
  change: (checked: boolean) => Action,
  appearance: { class: string; icon?: View.Content<Msg> },
) =>
  Checkbox(h, {
    key,
    props: {
      checked,
      readOnly: options.busy || options.pendingRecords.includes(key),
    },
    onEmit: { Toggled: ({ checked }) => options.act(change(checked)) },
    view: (checkbox) => {
      const { icon } = appearance;
      return CheckboxRoot(h, checkbox, {
        class: cn(
          appearance.class,
          icon !== undefined && "data-[unchecked]:text-foreground",
        ),
      })
        .attr("aria-label", label)
        .children(
          icon !== undefined
            ? h.span.class("contents [&_:is(svg,img)]:size-3").attr("aria-hidden", "true").children(icon)
            : CheckboxIndicator(h, checkbox),
        );
    },
  });

type RecordCompletion = {
  checked: boolean;
  completionKey: string;
  onCompletion: (checked: boolean) => Action;
};

const recordStatusSelect = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  record: { variant: "task" | "project"; id: string; name: string; status: Task["status"]; size: RecordRowSize },
) => {
  const { variant, id, name, status, size } = record;
  const pendingKey = recordKey(variant, id);
  const key = `status:${pendingKey}`;
  return StatusSelect(h, {
    key,
    status,
    recordName: name,
    compact: size === "small",
    open: options.openMenu === key,
    disabled: options.busy || options.pendingRecords.includes(pendingKey),
    changeOpen: (open) => open ? options.menuOpened(key) : options.menuClosed(key),
    changeStatus: (value) => value === status ? undefined : options.act(
      variant === "task"
        ? Action.UpdateTask({ id, payload: { status: value } })
        : Action.UpdateProjectStatus({ id, status: value }),
    ),
  });
};

const taskTypeBadgeColors = {
  feature: "var(--brand)",
  bug: "var(--destructive)",
  chore: "var(--muted-foreground)",
  improvement: "var(--success)",
};

const tintedBadgeStyle = (color: string) =>
  `--badge-tint:${color};background-color:color-mix(in srgb,var(--badge-tint) 20%,var(--background));border-color:color-mix(in srgb,var(--badge-tint) 60%,var(--border))`;

const recordItem = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  item: { name: string } & (
    | { variant: "habit"; size: "icon"; icon: View.Content<Msg> } & RecordCompletion
    | {
        size: RecordRowSize;
        notes?: string;
        drag?: { kind: "task" | "workout"; id: string } | undefined;
      } & (
        | {
            variant: "project";
            id: string;
            icon: string;
            status: Project["status"];
            editor: Editor;
            detail: View.Content<Msg>;
            meter?: View.Content<Msg> | undefined;
          }
        | { editor: Editor } & (
            | {
                variant: "task"; id: string; project: Project | undefined; date: string | null;
                status: Task["status"]; type: Task["type"];
              }
            | { variant: "workout" | "habit"; icon: View.Content<Msg> } & RecordCompletion
          )
      )
  ),
) => {
  const checkbox = (item.variant === "habit" || item.variant === "workout") && completionCheckbox(
    h, options, item.completionKey, `Complete ${item.name}`, item.checked, item.onCompletion,
    item.size === "icon"
      ? { class: "sr-only" }
      : {
          class: checkboxSize[item.size],
          icon: item.icon,
        },
  );
  if (item.size === "icon")
    return h.label
      .class(
        buttonVariants({ variant: item.checked ? "default" : "outline", size: "icon-sm" }),
        "relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring",
      )
      .attr("title", item.name)
      .children(checkbox, item.icon, h.span.class("sr-only").children(item.name));

  const { name, size } = item;
  const notes = item.notes && (item.variant === "task" || item.variant === "project")
    ? descriptionPreview(item.notes)
    : item.notes;
  const pending = options.pendingRecords.includes(
    item.variant === "task" || item.variant === "project" ? recordKey(item.variant, item.id) : item.completionKey,
  );
  const drag = pending ? undefined : item.drag;
  const small = size === "small";
  const badgeSize = small ? "sm" : "lg";
  const project = item.variant === "project";
  const taskProject = item.variant === "task" ? item.project : undefined;
  const taskDate = item.variant === "task" ? item.date : null;
  const taskDateLabel = taskDate && formatCalendarDay(taskDate, {
    dateStyle: "medium",
  });
  const typeBadge = item.variant === "task" && item.type !== null
    ? { label: taskTypes[item.type], icon: taskTypeIcons[item.type], color: taskTypeBadgeColors[item.type] }
    : undefined;
  const hasTrailingBadges = taskDate !== null || taskProject !== undefined || typeBadge !== undefined;
  const checked = item.variant === "task" ? item.status === "done" : !project && item.checked;
  const { detail, meter } = project ? item : {};
  const mainClass = cn(
    editClass,
    drag && "touch-none cursor-grab",
    project ? "flex-wrap gap-y-1"
      : hasTrailingBadges ? "flex-wrap gap-y-0.5"
      : "justify-start gap-x-1",
    small ? compactEditFocusClass : roundedEditFocusClass,
  );
  const mainContent = h.span
    .class(
      project ? "min-w-0 flex-[1_1_5rem]"
        : hasTrailingBadges ? "w-max min-w-0 max-w-full flex-auto"
        : "min-w-0 flex-1",
    )
    .children(
      h.span
        .class(project && "flex min-w-0 items-center gap-2")
        .children(
          project && h.span.class("shrink-0 text-foreground").attr("aria-hidden", "true")
            .children(LucideIconView(h, item.icon)),
          h.span
            .class(
              "font-medium",
              project ? "wrap-anywhere" : "block min-w-0 truncate",
              checked && "text-muted-foreground",
            )
            .attr("title", name)
            .children(name),
        ),
      notes && h.small.class(notesClass).attr("title", notes).children(notes),
    );
  return h.div
    .class(cn(
      rowClass(size),
      "hover:bg-muted focus-within:bg-muted",
      drag && "select-none",
      meter !== undefined && "flex-wrap gap-y-1",
    ))
    .attr(Sortable.item, drag && recordKey(drag.kind, drag.id))
    .children(
      checkbox && h.span.class(cn(checkboxOnlyClass, small && compactLeadingWidth))
        .children(checkbox),
      (item.variant === "task" || project) && recordStatusSelect(h, options, item),
      KitButton(h, {
        onPress: options.edit(item.editor),
        props: { disabled: pending, focusableWhenDisabled: true },
      })
        .class(mainClass)
        .attr(Sortable.handle, drag ? "" : undefined)
        .attr("aria-label", name)
        .attr("aria-description", [taskDateLabel, item.variant === "task" && statusLabels[item.status], typeBadge?.label]
          .filter(Boolean).join(", ") || undefined)
        .children(
          mainContent,
          detail,
          hasTrailingBadges && h.span.class(
            "flex min-w-0 max-w-full flex-wrap items-center justify-start gap-1",
          ).children(
            taskDate && Badge(h, { variant: "outline", size: badgeSize }).children(
              h.span.class("contents").attr("aria-hidden", "true").children(RecordIcon(h, "calendar")),
              h.el("time").attr("datetime", taskDate).children(taskDateLabel),
            ),
            typeBadge && Badge(h, { variant: "outline", size: badgeSize })
              .attr("style", tintedBadgeStyle(typeBadge.color))
              .children(
                h.span.class("contents").attr("aria-hidden", "true").children(typeBadge.icon(h)),
                typeBadge.label,
              ),
            taskProject && Badge(h, { variant: "outline", size: badgeSize, class: "max-w-full" })
              .attrs({
                title: taskProject.name,
                style: tintedBadgeStyle(taskProject.color),
              })
              .children(
                h.span.class("contents [&_img]:size-3.5").attr("aria-hidden", "true")
                  .children(LucideIconView(h, taskProject.icon)),
                h.span.class("truncate").children(taskProject.name),
              ),
          ),
        ),
      meter !== undefined && h.div.class("min-w-0 basis-full").children(meter),
    );
};

const tasks = <Msg>(
  h: Html.H<Msg>,
  items: Day["tasks"],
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

const emptyRecords = <Msg>(
  h: Html.H<Msg>,
  {
    icon,
    title,
    description,
    action,
  }: {
    icon: Parameters<typeof RecordIcon>[1];
    title: string;
    description: string;
    action: View.Content<Msg> | undefined;
  },
) =>
  h.div
    .class("flex flex-col items-center gap-3 py-4 text-center")
    .children(
      h.span
        .class(
          "grid size-9 place-items-center rounded-lg bg-brand-wash text-brand",
        )
        .children(RecordIcon(h, icon)),
      h.div
        .class("grid gap-1")
        .children(
          h.p.class("font-medium").children(title),
          h.p.class("text-xs text-muted-foreground").children(description),
        ),
      action,
    );

export const addRecord = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  editor: Editor,
  label: string,
  { unavailable = false, primary = false } = {},
) =>
  Button(h, {
    variant: primary ? "default" : "outline",
    size: "sm",
    props: { disabled: options.busy || unavailable },
    onPress: options.edit(editor),
  }).children(RecordIcon(h, "plus"), label);

export const taskPanel = <Msg>(
  h: Html.H<Msg>,
  items: Day["tasks"],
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
      ? tasks(h, items, options, "large", projectId !== undefined)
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
    ? panel(h, "In progress", tasks(h, active, options, "large"), { icon: ListTodo })
    : null;
};

export const recordDropDay = <Msg>(h: Html.H<Msg>, date: string) =>
  h.section
    .class(
      "data-[drop-active]:relative data-[drop-active]:after:pointer-events-none data-[drop-active]:after:absolute data-[drop-active]:after:inset-0 data-[drop-active]:after:z-10 data-[drop-active]:after:border-2 data-[drop-active]:after:border-ring",
    )
    .attr("data-day", date)
    .attr(Sortable.list, date);

const decodeDropDay = Schema.decodeUnknownOption(PlannerDay);

export const recordDragRegion = <Msg>(h: Html.H<Msg>, options: Options<Msg>) =>
  h.section
    .onMount(TrackRecordDrag({ disabled: options.busy, pending: options.pendingRecords }).pipe(Mount.map((event) => {
      if (options.busy || event._tag !== "Dropped" || event.from.list === event.to.list ||
        options.pendingRecords.includes(event.id))
        return Component.noop;
      const destination = decodeDropDay(event.to.list);
      const day = options.data.days.find(({ date }) => date === event.from.list);
      if (!day || destination._tag === "None") return Component.noop;
      const date = destination.value;
      const task = day.tasks.find(({ id }) => recordKey("task", id) === event.id);
      if (task) return options.act(Action.UpdateTask({ id: task.id, payload: { date } }));
      const workout = day.workouts.find(({ id }) => recordKey("workout", id) === event.id);
      if (workout) {
        const days = (instantMillis(date) - instantMillis(day.date)) / 86_400_000;
        const start = DateTime.makeZonedUnsafe(workout.startDate, { timeZone: options.timeZone });
        const startDate = DateTime.formatIso(DateTime.add(start, { days }));
        return options.act(Action.UpdateWorkout({ id: workout.id, payload: { startDate }, moveTo: date }));
      }
      return Component.noop;
    })));

const workoutEditor = (workout: Day["workouts"][number]): Editor => {
  const total = Math.round(workout.durationMinutes * 60);
  return {
    kind: "workout",
    id: workout.id,
    fields: {
      activityType: workout.activityType,
      status: workout.status,
      startDate: DateTime.formatIsoOffset(inLocalZone(workout.startDate)).slice(0, 16),
      minutes: String(Math.floor(total / 60)),
      seconds: String(total % 60),
      indoor: String(workout.indoor),
      distance: workout.distanceKilometres?.toString() ?? "",
      notes: workout.notes ?? "",
    },
  };
};

const workoutList = <Msg>(
  h: Html.H<Msg>,
  items: Day["workouts"],
  options: Options<Msg>,
  compact: boolean,
) =>
  h.ul.class(!compact && "divide-y").children(
    items.map((workout) => {
      const { label } = workoutActivity(workout.activityType);
      const Icon = workoutActivityIcon(workout.activityType);
      return h.li.key(workout.id).children(recordItem(h, options, {
        variant: "workout",
        name: label,
        checked: workout.status === "completed",
        editor: workoutEditor(workout),
        size: compact ? "small" : "large",
        drag: compact ? { kind: "workout", id: workout.id } : undefined,
         completionKey: recordKey("workout", workout.id),
        onCompletion: (checked) => Action.UpdateWorkout({
          id: workout.id, payload: { status: checked ? "completed" : "planned" },
        }),
        icon: Icon(h, { size: 16 }),
      }));
    }),
  );

export const dayPlan = <Msg>(
  h: Html.H<Msg>,
  item: Day,
  options: Options<Msg>,
  layout: "today" | "compact",
) => {
  const today = layout === "today";
  const compact = !today;
  const dayPanel = (
    kind: "habit" | "workout",
    hasItems: boolean,
    content: View.Content<Msg>,
  ) => {
    if (!today) return hasItems && content;
    const habit = kind === "habit";
    const title = habit ? "Habits" : "Workouts";
    const add = addRecord(
      h,
      options,
      createEditor(kind, item.date),
      habit ? "Add habit" : "Add workout",
      { primary: !hasItems },
    );
    return panel(
      h,
      title,
      hasItems
        ? content
        : emptyRecords(h, {
            icon: habit ? "circle-check" : "activity",
            title: habit ? "No habits scheduled" : "No workouts scheduled",
            description: habit
              ? "Add a habit to build into your routine."
              : "Plan a workout for this day.",
            action: add,
          }),
      { icon: habit ? CircleCheck : Dumbbell, action: hasItems ? add : undefined, slot: "today-records" },
    );
  };
  return h.div
    .class(
      today && "grid grid-cols-1 gap-4",
      compact && "flex min-w-0 flex-col",
    )
    .children(
      today && taskPanel(h, item.tasks, options, { date: item.date }),
      dayPanel(
        "habit",
        item.habits.length > 0,
        h.ul.class(today ? "divide-y" : "flex flex-wrap gap-1.5 px-2 py-1").children(
          item.habits.map(({ habit, date, completed }) => {
            const key = `habit:${habit.id}:${date}`;
            const editor: Editor = {
              kind: "habit",
              id: habit.id,
              fields: {
                name: habit.name,
                startDate: habit.startDate,
                icon: habit.icon,
                notes: habit.notes,
              },
            };
            const actions = [
              { value: "edit", label: "Edit" },
              { value: "delete", label: "Delete" },
            ];
            return h.li
              .key(habit.id)
              .children(
                ContextMenu(h, {
                  key,
                  props: { open: options.openMenu === key, items: actions },
                  onEmit: {
                    Highlighted: () => undefined,
                    Settled: () => undefined,
                    RequestedOpen: () => options.menuOpened(key),
                    RequestedClose: () => options.menuClosed(key),
                    Picked: ({ value }) => {
                      if (value === "edit") return options.edit(editor);
                      const target = deleteTargetFor(editor);
                      return target && options.remove(target);
                    },
                  },
                  view: (contextMenu) =>
                    contextMenu
                      .trigger(h.div.attr("data-habit", habit.name))
                      .children(
                         recordItem(h, options, {
                           variant: "habit",
                           ...(today ? { editor, size: "large" as const } : { size: "icon" as const }),
                           name: habit.name,
                           checked: completed,
                            completionKey: recordKey("habit", habit.id),
                           onCompletion: (checked) =>
                             Action.CompleteHabit({ id: habit.id, date, completed: checked }),
                           icon: LucideIconView(h, habit.icon),
                         }),
                        ContextMenuPositioner(h, contextMenu).children(
                          ContextMenuPopup(h, contextMenu)
                            .attr("aria-label", `Actions for ${habit.name}`)
                            .children(
                              actions.map(({ value, label }) =>
                                ContextMenuItem(h, contextMenu, { value })
                                  .key(value)
                                  .children(label),
                              ),
                            ),
                        ),
                      ),
                }),
              );
          }),
        ),
      ),
      compact && item.tasks.length > 0 && tasks(h, item.tasks, options, "small"),
      dayPanel(
        "workout",
        item.workouts.length > 0,
        workoutList(h, item.workouts, options, compact),
      ),
    );
};

export const todayPlan = <Msg>(
  h: Html.H<Msg>,
  date: string,
  options: Options<Msg>,
) => {
  const item = options.data.days.find((day) => day.date === date);
  return h.section
    .key(date)
    .attr("data-day", date)
    .attr("data-slot", "today-plan")
    .children(
      dayPlan(
        h,
        item ?? { date, tasks: [], habits: [], workouts: [] },
        options,
        "today",
      ),
    );
};

export const projectEditor = (project: Project): Editor => ({
  kind: "project",
  id: project.id,
  fields: {
    name: project.name,
    status: project.status,
    icon: project.icon,
    notes: project.notes,
    color: project.color,
    goalType: project.goalType,
    goalMinutes: String(project.goalMinutes),
    weeklyGoalMinutes: String(project.weeklyGoalMinutes),
  },
});

const projectRecord = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  project: Project,
) => {
  const blocks = options.data.blocks.filter((block) => block.referenceType === "project" && block.referenceId === project.id);
  const daily = project.weeklyGoalMinutes === 0 && project.goalMinutes > 0;
  const minutes = daily
    ? blocks.reduce(
        (sum, block) => sum + blockMinutes(block, day, now, options.timeZone),
        0,
      )
    : weeklyMinutes(blocks, day, now, options.timeZone);
  const target = daily ? project.goalMinutes : project.weeklyGoalMinutes;
  const over = project.goalType === "maximum" && target > 0 && minutes > target;
  return {
    variant: "project" as const,
    size: "large" as const,
    name: project.name,
    id: project.id,
    icon: project.icon,
    status: project.status,
    editor: projectEditor(project),
    detail: h.span
      .class("tabular-nums", over ? "text-destructive" : "text-muted-foreground")
      .children(
        `${daily ? "Day: " : ""}${formatNumber(minutes / 60)}h${target > 0 ? ` / ${formatNumber(target / 60)}h` : ""}`,
      ),
    meter:
      target > 0
        ? Progress(h, {
            key: project.id,
            props: {
              max: target,
              value: minutes,
              valueText: `${duration(minutes)} tracked of ${duration(target)} ${project.goalType}`,
            },
            view: (progress) =>
              ProgressRoot(h, progress, { class: "block" })
                .attr("aria-label", `${project.name} ${daily ? "daily" : "weekly"} target`)
                .children(
                  ProgressTrack(h, progress, {
                    class: "bg-muted ring-1 ring-border ring-inset",
                  }).children(
                    ProgressIndicator(h, progress, {
                      class: over ? "bg-destructive" : "bg-[color:var(--goal-color)]",
                    }),
                  ),
                ),
          })
        : undefined,
  };
};

export const projects = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) => {
  const active = options.data.projects.filter((project) => !project.archived);
  const add = addRecord(
    h,
    options,
    createEditor("project", day),
    "Add project",
    { primary: active.length === 0 },
  );
  return panel(
    h,
    "Projects",
    active.length === 0
      ? emptyRecords(h, {
          icon: "clock",
          title: "No projects yet",
          description: "Add something you want to work on or track time for.",
          action: add,
        })
      : h.ul.class("divide-y").children(
          active.map((project) =>
            h.li.key(project.id).attr("style", `--goal-color:${project.color}`).children(
              recordItem(h, options, projectRecord(h, day, now, options, project)),
            ),
          ),
        ),
    { icon: FolderOpen, action: active.length > 0 ? add : undefined },
  );
};
