import { Button as KitButton, Checkbox, Sortable } from "effect/ui/kit";
import { Badge } from "@/components/effectcn/badge";
import { Button, buttonVariants } from "@/components/effectcn/button";
import { CheckboxIndicator, CheckboxRoot } from "@/components/effectcn/checkbox";
import { Skeleton } from "@/components/effectcn/skeleton";
import { descriptionPreview } from "@/components/rich-text-description";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { cn } from "@/lib/cn";
import { blockReferenceValue } from "@/services/timeline/schema";
import { defaultProjectColor, defaultProjectIcon, type Project } from "@/services/projects/schema";
import { taskTypes, type Task } from "@/services/tasks/schema";
import { statusLabels } from "@/lib/status";
import type { PlannerData } from "@/lib/planner-data";
import { defaultWorkoutActivity } from "@/services/workouts/activities";
import { Action, recordKey, type DeleteTarget, type Editor } from "@/lib/editor";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import { LucideIconView, RecordIcon, taskTypeIcons } from "@/components/record-icon";
import { StatusSelect } from "@/components/status-select";
import { formatCalendarDay } from "@/lib/planner-date";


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
  createForDay: (day: string) => Msg;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
};

export const createForDayButton = <Msg>(h: Html.H<Msg>, options: Options<Msg>, day: string) =>
  Button(h, {
    variant: "ghost",
    size: "icon-sm",
    props: { disabled: options.busy },
    onPress: options.createForDay(day),
  }).attrs({
    "aria-label": `Create for ${formatCalendarDay(day, { dateStyle: "full" })}`,
    "aria-haspopup": "dialog",
  }).children(RecordIcon(h, "plus"));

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

export type RecordRowSize = "small" | "large";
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

export const recordItem = <Msg>(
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

export const emptyRecords = <Msg>(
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
