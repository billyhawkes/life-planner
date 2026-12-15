import {
  Button as KitButton,
  Checkbox,
  ContextMenu,
  Menu,
  Progress,
} from "effect/ui/kit";
import { DateTime } from "effect";
import { GripVertical } from "@krak-stack/registry/lucide-effect";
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
  MenuItem,
  MenuPopup,
  MenuPositioner,
  MenuTrigger,
} from "@/components/effectcn/menu";
import {
  ProgressIndicator,
  ProgressRoot,
  ProgressTrack,
} from "@/components/effectcn/progress";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { cn } from "@/lib/cn";
import { goalStatuses } from "@/services/goals/schema";
import type { PlannerSnapshot } from "@/planner-snapshot";
import {
  blockMinutes,
  duration,
  weeklyMinutes,
} from "@/services/timeline/helpers";
import { formatNumber, localDateTime } from "@/services/workouts/helpers";
import { workoutActivityIcon } from "./workout-icon";
import { defaultWorkoutActivity, workoutActivity } from "@/services/workouts/activities";
import {
  Action,
  deleteTargetFor,
  type DeleteTarget,
  type Editor,
} from "@/app/editor-state";
import { DEFAULT_HABIT_ICON } from "@/services/habits/schema";
import { HabitIconView, RecordIcon } from "./record-icon";
import { panel } from "./panel";

type Day = PlannerSnapshot["days"][number];
export type Options<Msg> = {
  data: PlannerSnapshot;
  timeZone: string;
  busy: boolean;
  edit: (editor: Editor) => Msg;
  remove: (target: DeleteTarget) => Msg;
  act: (action: Action, checkboxKey?: string) => Msg;
  pendingCheckboxes: readonly string[];
  openMenu: string | null;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
  taskDropDay: string | null;
  taskDropEntered: (day: string) => Msg;
  taskDropLeft: (day: string) => Msg;
};

export const taskDragType = "application/x-life-planner-task";
export const workoutDragType = "application/x-life-planner-workout";

export const createEditor = (
  kind: Editor["kind"],
  day: string,
  labelId = "",
): Editor => ({
  kind,
  id: null,
  fields: {
    task: { title: "", date: day },
    habit: { icon: DEFAULT_HABIT_ICON, startDate: day },
    goal: { status: "planned" },
    workout: {
      activityType: defaultWorkoutActivity.label,
      status: "planned",
      startDate: `${day}T08:00`,
      minutes: "30",
      seconds: "0",
      indoor: "false",
    },
    label: {
      goalType: "minimum",
      goalMinutes: "0",
      weeklyGoalMinutes: "0",
      color: "#327b68",
    },
    block: { labelId, startTime: `${day}T09:00`, endTime: `${day}T10:00` },
  }[kind],
});

const createItems = [
  { value: "task", label: "Task" },
  { value: "workout", label: "Workout" },
  { value: "habit", label: "Habit" },
  { value: "goal", label: "Personal goal" },
  { value: "label", label: "Time goal" },
  { value: "block", label: "Time" },
] as const;

export const CreateMenu = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  day: string,
  {
    dashboard = false,
    compact = false,
    dayScoped = false,
  }: { dashboard?: boolean; compact?: boolean; dayScoped?: boolean } = {},
) => {
  const key = dayScoped ? `create:day:${day}` : "create:header";
  const menuLabel = dayScoped
    ? `Create for ${new Date(`${day}T12:00`).toLocaleDateString("en", {
        dateStyle: "full",
      })}`
    : "Create an item";
  const activeLabel = options.data.labels.find((label) => !label.archived);
  const items = createItems
    .filter(({ value }) =>
      dayScoped
        ? value !== "goal" && value !== "label"
        : value !== "goal" || dashboard,
    )
    .map((item) => ({
      ...item,
      disabled: item.value === "block" && !activeLabel,
    }));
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
          const item = items.find(({ value }) => value === event.value);
          if (item)
            return options.edit(
              createEditor(
                item.value,
                dashboard && !dayScoped && item.value === "task" ? "" : day,
                activeLabel?.id,
              ),
            );
        }
      }
    },
    view: (menu) =>
      h.div.children(
        MenuTrigger(h, menu, {
          variant: dayScoped ? "ghost" : "default",
          size: dayScoped ? "icon-sm" : undefined,
          class: compact ? "max-[399px]:w-8.5 max-[399px]:px-0" : undefined,
        })
          .attr("aria-label", dayScoped ? menuLabel : undefined)
          .children(
            RecordIcon(h, "plus"),
            !dayScoped &&
              h.span.class(compact && "max-[399px]:sr-only").children("Create"),
          ),
        MenuPositioner(h, menu).children(
          MenuPopup(h, menu)
            .attr("aria-label", menuLabel)
            .children(
              items.map(({ value, label }) =>
                MenuItem(h, menu, { value }).key(value).children(label),
              ),
            ),
        ),
      ),
  });
};

const recordRowClass =
  "flex min-w-0 items-center hover:bg-muted focus-within:bg-muted";
const recordRowSpacing =
  "min-h-11 gap-1.5 rounded-md px-2 py-0.5 pointer-fine:min-h-9";
const rowClass = cn(recordRowClass, recordRowSpacing, "relative isolate");
const compactRowSpacing = "min-h-11 gap-1.5 px-2 py-1 text-xs pointer-fine:min-h-8";
const compactLeadingWidth = "w-5.5";
const checkboxSlotClass = "grid w-7 shrink-0 place-items-center self-stretch";
const checkboxLabelClass = cn(checkboxSlotClass, "relative z-2 cursor-pointer");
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
const wrapEditClass = "flex-wrap gap-y-1";
const titleClass = "font-medium wrap-anywhere";
const notesClass = "mt-1 block truncate text-sm text-muted-foreground";
const badgeClass =
  "inline-flex items-center rounded-sm bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground";

const completionIconClass = (checked: boolean) =>
  buttonVariants({ variant: checked ? "default" : "outline", size: "icon-sm" });

const completionCheckbox = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  key: string,
  label: string,
  checked: boolean,
  change: (checked: boolean) => Action,
  appearance?: { class?: string; icon?: View.Content<Msg> },
) =>
  Checkbox(h, {
    key,
    props: {
      checked,
      disabled: options.busy || options.pendingCheckboxes.includes(key),
    },
    onEmit: { Toggled: ({ checked }) => options.act(change(checked), key) },
    view: (checkbox) => {
      const icon = appearance?.icon;
      return CheckboxRoot(h, checkbox, {
        class: cn(
          appearance?.class ?? "size-4.5",
          icon !== undefined && "data-[unchecked]:text-foreground",
        ),
      })
        .attr("aria-label", label)
        .children(
          icon !== undefined
            ? h.span.class("contents [&_svg]:size-3").attr("aria-hidden", "true").children(icon)
            : CheckboxIndicator(h, checkbox),
        );
    },
  });

const recordItem = <Msg>(
  h: Html.H<Msg>,
  options: Options<Msg>,
  item: {
    name: string;
    checked: boolean;
    completionKey: string;
    onCompletion: (checked: boolean) => Action;
  } & (
    | { variant: "habit"; size: "icon"; icon: View.Content<Msg> }
    | {
        size?: "small" | "large";
        editor: Editor;
        notes?: string;
        drag?: { type: string; id: string } | undefined;
      } & (
        | { variant: "task"; icon?: never }
        | { variant: "workout" | "habit"; icon: View.Content<Msg> }
      )
  ),
) => {
  const checkbox = completionCheckbox(
    h,
    options,
    item.completionKey,
    `Complete ${item.name}`,
    item.checked,
    item.onCompletion,
    item.variant === "habit"
      ? (item.size === "icon" ? { class: "sr-only" } : undefined)
      : { class: "size-5", ...(item.variant === "workout" && { icon: item.icon }) },
  );
  if (item.size === "icon")
    return h.label
      .class(
        completionIconClass(item.checked),
        "relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring",
      )
      .attr("title", item.name)
      .children(checkbox, item.icon, h.span.class("sr-only").children(item.name));

  const { name, editor, checked, notes, size, drag } = item;
  const icon = item.variant === "habit" && item.icon;
  const small = size === "small";
  return h.div
    .class(cn(rowClass, small && cn(compactRowSpacing, "rounded-none")))
    .children(
      h.span.class(cn(checkboxOnlyClass, small && compactLeadingWidth)).children(checkbox),
      KitButton(h, { onPress: options.edit(editor) })
        .class(
          cn(
            editClass,
            "justify-start gap-x-1",
            small ? compactEditFocusClass : roundedEditFocusClass,
          ),
        )
        .attr("aria-label", name)
        .children(
          icon &&
            h.span
              .class(
                "grid size-5.5 shrink-0 place-items-center [&_svg]:size-4",
                checked && "text-muted-foreground",
              )
              .attr("aria-hidden", "true")
              .children(icon),
          h.span.class("min-w-0 flex-1").children(
            h.span
              .class("block truncate font-medium", checked && "text-muted-foreground")
              .attr("title", name)
              .children(name),
            notes && h.small.class(notesClass).attr("title", notes).children(notes),
          ),
        ),
      drag && !options.busy &&
        h.span
          .class("relative z-2 -ms-1 grid w-5 shrink-0 cursor-grab place-items-center self-stretch text-muted-foreground active:cursor-grabbing [&_svg]:pointer-events-none")
          .attrs({ "aria-hidden": "true", title: "Drag to another day" })
          .draggable({ [drag.type]: drag.id }, { effectAllowed: "move" })
          .children(GripVertical(h, { size: 14 })),
    );
};

const tasks = <Msg>(
  h: Html.H<Msg>,
  items: Day["tasks"],
  options: Options<Msg>,
  compact = false,
) =>
  h.ul
    .class(!compact && "divide-y")
    .attr("data-slot", "task-list")
    .children(
      items.map((task) => {
        const editor: Editor = {
          kind: "task",
          id: task.id,
          fields: {
            title: task.title,
            date: task.date ?? "",
            notes: task.notes,
          },
        };
        return h.li.key(task.id).children(recordItem(h, options, {
          variant: "task",
          name: task.title,
          checked: task.completed,
          editor,
          notes: compact ? "" : task.notes,
          size: compact ? "small" : "large",
          drag: compact ? { type: taskDragType, id: task.id } : undefined,
          completionKey: `task-${task.id}`,
          onCompletion: (completed) => Action.UpdateTask({ id: task.id, payload: { completed } }),
        }));
      }),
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
    action: View.Content<Msg>;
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

export const goals = <Msg>(h: Html.H<Msg>, options: Options<Msg>) => {
  const empty = options.data.goals.length === 0;
  const add = addRecord(
    h,
    options,
    createEditor("goal", ""),
    "Add personal goal",
    { primary: empty },
  );
  return panel(
    h,
    "Personal goals",
    empty
      ? emptyRecords(h, {
          icon: "circle-check",
          title: "No personal goals yet",
          description: "Add something you’d like to work toward.",
          action: add,
        })
      : h.ul.class("divide-y").children(
          options.data.goals.map((goal) => {
            const editor: Editor = {
              kind: "goal",
              id: goal.id,
              fields: {
                title: goal.title,
                status: goal.status,
                notes: goal.notes,
              },
            };
            return h.li
              .key(goal.id)
              .class(rowClass)
              .attr("data-slot", "goal-row")
              .children(
                h.label
                  .class(checkboxLabelClass)
                  .children(
                    completionCheckbox(
                      h,
                      options,
                      `goal-${goal.id}`,
                      `Complete ${goal.title}`,
                      goal.status === "achieved",
                      (completed) =>
                        Action.Save({
                          editor: {
                            ...editor,
                            fields: {
                              ...editor.fields,
                              status: completed ? "achieved" : "active",
                            },
                          },
                        }),
                    ),
                  ),
                KitButton(h, { onPress: options.edit(editor) })
                   .class(editClass, roundedEditFocusClass, wrapEditClass)
                  .attr("aria-label", goal.title)
                  .children(
                    h.span
                      .class("min-w-0 flex-[1_1_5rem]")
                      .children(
                        h.span.class(titleClass).children(goal.title),
                        goal.notes &&
                          h.small
                            .class(notesClass)
                            .attr("title", goal.notes)
                            .children(goal.notes),
                      ),
                    h.span
                      .class(
                        cn(
                          badgeClass,
                          "flex-none bg-muted text-muted-foreground data-[status=active]:bg-brand-soft data-[status=active]:text-brand-soft-foreground data-[status=achieved]:bg-accent data-[status=achieved]:text-accent-foreground",
                        ),
                      )
                      .attr("data-status", goal.status)
                      .children(goalStatuses[goal.status]),
                  ),
              );
          }),
        ),
    { action: empty ? undefined : add },
  );
};

export const taskPanel = <Msg>(
  h: Html.H<Msg>,
  items: Day["tasks"],
  options: Options<Msg>,
  date?: string,
) => {
  const inbox = date === undefined;
  const title = inbox ? "Inbox" : "Tasks";
  const add = addRecord(
    h,
    options,
    createEditor("task", date ?? ""),
    "Add task",
    { primary: items.length === 0 },
  );
  return panel(
    h,
    title,
    items.length > 0
      ? tasks(h, items, options)
      : emptyRecords(h, {
          icon: inbox ? "inbox" : "calendar",
          title: inbox ? "Your inbox is empty" : "No tasks scheduled",
          description: inbox
            ? "Capture a task now and schedule it later."
            : "Add a task to plan what you’ll do on this day.",
          action: add,
        }),
    {
      action: items.length > 0 ? add : undefined,
      slot: inbox ? undefined : "today-records",
    },
  );
};

export const recordDropDay = <Msg>(
  h: Html.H<Msg>,
  date: string,
  options: Options<Msg>,
) => {
  const taskZone = h.section
    .class(
      "data-[drop-active]:relative data-[drop-active]:isolate data-[drop-active]:after:pointer-events-none data-[drop-active]:after:absolute data-[drop-active]:after:inset-0 data-[drop-active]:after:z-10 data-[drop-active]:after:border-2 data-[drop-active]:after:border-ring",
    )
    .attrs({
      "data-day": date,
      "data-drop-active":
        !options.busy && options.taskDropDay === date ? "" : undefined,
    });
  return options.busy
    ? taskZone
    : taskZone
        .dropTarget({ accepts: [taskDragType, workoutDragType], dropEffect: "move" })
        .on("dragenter", options.taskDropEntered(date))
        .on("dragleave", options.taskDropLeft(date))
        .on("drop", ({ data }) => {
          const taskId = data[taskDragType];
          const workoutId = data[workoutDragType];
          for (const day of options.data.days) {
            if (day.date === date) continue;
            const task = day.tasks.find((task) => task.id === taskId);
            if (task) return options.act(Action.UpdateTask({ id: task.id, payload: { date } }));
            const workout = day.workouts.find((workout) => workout.id === workoutId);
            if (workout) {
              const days = (Date.parse(date) - Date.parse(day.date)) / 86_400_000;
              const start = DateTime.makeZonedUnsafe(workout.startDate, { timeZone: options.timeZone });
              const startDate = DateTime.formatIso(DateTime.add(start, { days }));
              return options.act(Action.UpdateWorkout({ id: workout.id, payload: { startDate } }));
            }
          }
        });
};

const workoutEditor = (workout: Day["workouts"][number]): Editor => {
  const total = Math.round(workout.durationMinutes * 60);
  return {
    kind: "workout",
    id: workout.id,
    fields: {
      activityType: workout.activityType,
      status: workout.status,
      startDate: localDateTime(new Date(workout.startDate)),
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
        drag: compact ? { type: workoutDragType, id: workout.id } : undefined,
        completionKey: `workout-${workout.id}`,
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
      { action: hasItems ? add : undefined, slot: "today-records" },
    );
  };
  return h.div
    .class(
      today && "grid grid-cols-1 gap-4",
      compact && "flex min-w-0 flex-col",
    )
    .children(
      today && taskPanel(h, item.tasks, options, item.date),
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
                           ...(today ? { editor } : { size: "icon" as const }),
                           name: habit.name,
                           checked: completed,
                           completionKey: `habit-${habit.id}-${date}`,
                           onCompletion: (checked) =>
                             Action.CompleteHabit({ id: habit.id, date, completed: checked }),
                           icon: HabitIconView(h, habit.icon),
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
      compact && item.tasks.length > 0 && tasks(h, item.tasks, options, compact),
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

export const timeGoals = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) => {
  const labels = options.data.labels.filter((label) => !label.archived);
  const add = addRecord(
    h,
    options,
    createEditor("label", day),
    "Add time goal",
    { primary: labels.length === 0 },
  );
  return panel(
    h,
    "Time goals",
    labels.length === 0
      ? emptyRecords(h, {
          icon: "clock",
          title: "No time goals yet",
          description: "Set a target for how you want to spend your time.",
          action: add,
        })
      : h.ul.class("grid gap-3").children(
          labels.map((label) => {
            const blocks = options.data.blocks.filter(
              (block) => block.labelId === label.id,
            );
            const daily =
              label.weeklyGoalMinutes === 0 && label.goalMinutes > 0;
            const minutes = daily
              ? blocks.reduce(
                  (sum, block) =>
                    sum + blockMinutes(block, day, now, options.timeZone),
                  0,
                )
              : weeklyMinutes(blocks, day, now, options.timeZone);
            const target = daily ? label.goalMinutes : label.weeklyGoalMinutes;
            const session = blocks.find((block) => block.endTime === null);
            const over =
              label.goalType === "maximum" && target > 0 && minutes > target;
            return h.li
              .key(label.id)
              .class("grid min-w-0 gap-1.5")
              .attr("style", `--goal-color:${label.color}`)
              .children(
                h.div
                  .class(
                    "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs",
                  )
                  .children(
                    Button(h, {
                      variant: "ghost",
                      size: "sm",
                      class:
                        "h-auto min-h-7 min-w-0 max-w-full justify-self-start px-1.5 text-start leading-normal whitespace-normal wrap-anywhere",
                      onPress: options.edit({
                        kind: "label",
                        id: label.id,
                        fields: {
                          name: label.name,
                          color: label.color,
                          goalType: label.goalType,
                          goalMinutes: String(label.goalMinutes),
                          weeklyGoalMinutes: String(label.weeklyGoalMinutes),
                        },
                      }),
                    }).children(label.name),
                    h.span
                      .class(
                        "text-center tabular-nums",
                        over ? "text-destructive" : "text-muted-foreground",
                      )
                      .children(
                        `${daily ? "Day: " : ""}${formatNumber(minutes / 60)}h${target > 0 ? ` / ${formatNumber(target / 60)}h` : ""}`,
                      ),
                    Button(h, {
                      variant: session ? "secondary" : "ghost",
                      size: "icon-sm",
                      class: "justify-self-end",
                      props: { disabled: options.busy },
                      onPress: options.act(
                        session
                          ? Action.Stop({ id: session.id })
                          : Action.Start({
                              labelId: label.id,
                              confirmMaximum: false,
                            }),
                      ),
                    })
                      .attrs({
                        "aria-label": session
                          ? `Stop timer for ${label.name}`
                          : `Start timer for ${label.name}`,
                        title: session ? "Stop and save" : "Start timer",
                      })
                      .children(RecordIcon(h, session ? "stop" : "play")),
                  ),
                target > 0
                  ? Progress(h, {
                      key: label.id,
                      props: {
                        max: target,
                        value: minutes,
                        valueText: `${duration(minutes)} tracked of ${duration(target)} ${label.goalType}`,
                      },
                      view: (progress) =>
                        ProgressRoot(h, progress, {
                          class: "block",
                        })
                          .attr(
                            "aria-label",
                            `${label.name} ${daily ? "daily" : "weekly"} goal`,
                          )
                          .children(
                            ProgressTrack(h, progress, {
                              class: "bg-muted ring-1 ring-border ring-inset",
                            }).children(
                              ProgressIndicator(h, progress, {
                                class: over
                                  ? "bg-destructive"
                                  : "bg-[color:var(--goal-color)]",
                              }),
                            ),
                          ),
                    })
                  : h.p
                      .class("text-center text-xs text-muted-foreground")
                      .children("Set a target to see progress."),
              );
          }),
        ),
    { action: labels.length > 0 ? add : undefined },
  );
};
