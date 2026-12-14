import {
  Button as KitButton,
  Checkbox,
  ContextMenu,
  Menu,
  Progress,
} from "effect/ui/kit";
import { GripVertical } from "@krak-stack/registry/lucide-effect";
import { Button } from "@/components/effectcn/button";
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
  act: (action: Action) => Msg;
  openMenu: string | null;
  menuOpened: (key: string) => Msg;
  menuClosed: (key: string) => Msg;
  taskDropDay: string | null;
  taskDropEntered: (day: string) => Msg;
  taskDropLeft: (day: string) => Msg;
};

export const taskDragType = "application/x-life-planner-task";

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
      activityType: "Running",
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
  }: { dashboard?: boolean; compact?: boolean } = {},
) => {
  const key = "create:header";
  const activeLabel = options.data.labels.find((label) => !label.archived);
  const items = createItems
    .filter(({ value }) => value !== "goal" || dashboard)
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
                dashboard && item.value === "task" ? "" : day,
                activeLabel?.id,
              ),
            );
        }
      }
    },
    view: (menu) =>
      h.div.children(
        MenuTrigger(h, menu, {
          variant: "default",
          class: compact ? "max-[399px]:w-8.5 max-[399px]:px-0" : undefined,
        }).children(
          RecordIcon(h, "plus"),
          h.span.class(compact && "max-[399px]:sr-only").children("Create"),
        ),
        MenuPositioner(h, menu).children(
          MenuPopup(h, menu)
            .attr("aria-label", "Create an item")
            .children(
              items.map(({ value, label }) =>
                MenuItem(h, menu, { value }).key(value).children(label),
              ),
            ),
        ),
      ),
  });
};

const rowClass =
  "relative isolate flex min-w-0 items-center gap-1.5 rounded-md px-3 py-1 hover:bg-muted focus-within:bg-muted";
const rowActionClass = "relative z-2 grid size-11 flex-none place-items-center";
const compactActionClass = "pointer-fine:h-9 pointer-fine:w-8";
const toggleClass = "cursor-pointer [&>[role=checkbox]]:size-5.5";
const editClass =
  "flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-x-2 text-start after:absolute after:inset-0 after:z-1 after:content-['']";
const roundedEditFocusClass =
  "after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring";
const wrapEditClass = "flex-wrap gap-y-1";
const titleClass = "font-medium wrap-anywhere";
const notesClass = "mt-1 block truncate text-sm text-muted-foreground";
const badgeClass =
  "inline-flex items-center rounded-sm bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground";

const completionCheckbox = <Msg>(
  h: Html.H<Msg>,
  key: string,
  label: string,
  checked: boolean,
  disabled: boolean,
  change: (checked: boolean) => Msg,
  className?: string,
) =>
  Checkbox(h, {
    key,
    props: { checked, disabled },
    onEmit: { Toggled: ({ checked }) => change(checked) },
    view: (checkbox) =>
      CheckboxRoot(h, checkbox, { class: className })
        .attr("aria-label", label)
        .children(CheckboxIndicator(h, checkbox)),
  });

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
        return h.li
          .key(task.id)
          .class(
            cn(
              rowClass,
              compact && "gap-0.5 rounded-none px-1 py-1 text-[0.8rem]",
            ),
          )
          .children(
            h.label
              .class(
                cn(
                  rowActionClass,
                  toggleClass,
                  compact ? compactActionClass : "w-8 justify-items-start",
                ),
              )
              .children(
                completionCheckbox(
                  h,
                  `task-${task.id}`,
                  `Complete ${task.title}`,
                  task.completed,
                  options.busy,
                  (completed) =>
                    options.act(
                      Action.CompleteTask({ id: task.id, completed }),
                    ),
                ),
              ),
            KitButton(h, { onPress: options.edit(editor) })
              .class(
                cn(
                  editClass,
                  !compact && wrapEditClass,
                  compact
                    ? "focus-visible:outline-hidden focus-visible:after:border-2 focus-visible:after:border-ring"
                    : roundedEditFocusClass,
                ),
              )
              .attr("aria-label", task.title)
              .children(
                h.span
                  .class("min-w-0", !compact && "flex-[1_1_5rem]")
                  .children(
                    h.span
                      .class(
                        titleClass,
                        task.completed && "line-through opacity-60",
                      )
                      .children(task.title),
                    !compact &&
                      task.notes &&
                      h.small
                        .class(notesClass)
                        .attr("title", task.notes)
                        .children(task.notes),
                  ),
              ),
            compact &&
              !options.busy &&
              h.span
                .class(
                  "relative z-2 grid h-9 w-6 shrink-0 cursor-grab place-items-center text-muted-foreground active:cursor-grabbing [&_svg]:pointer-events-none",
                )
                .attrs({ "aria-hidden": "true", title: "Drag to another day" })
                .draggable({ [taskDragType]: task.id }, { effectAllowed: "move" })
                .children(GripVertical(h, { size: 14 })),
          );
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
                  .class(
                    cn(rowActionClass, toggleClass, "w-8 justify-items-start"),
                  )
                  .children(
                    completionCheckbox(
                      h,
                      `goal-${goal.id}`,
                      `Complete ${goal.title}`,
                      goal.status === "achieved",
                      options.busy,
                      (completed) =>
                        options.act(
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

export const taskDropDay = <Msg>(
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
        .dropTarget({ accepts: [taskDragType], dropEffect: "move" })
        .on("dragenter", options.taskDropEntered(date))
        .on("dragleave", options.taskDropLeft(date))
        .on("drop", ({ data }) => {
          const id = data[taskDragType];
          for (const day of options.data.days) {
            const task = day.tasks.find((task) => task.id === id);
            if (!task) continue;
            if (day.date === date) return undefined;
            return options.act(
              Action.Save({
                editor: {
                  kind: "task",
                  id: task.id,
                  fields: { title: task.title, notes: task.notes, date },
                },
              }),
            );
          }
        });
};

export const dayPlan = <Msg>(
  h: Html.H<Msg>,
  item: Day,
  options: Options<Msg>,
  layout: "today" | "week" | "calendar",
) => {
  const today = layout === "today";
  const calendar = layout === "calendar";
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
      compact && "flex min-w-0 flex-col [&>:not([data-slot=task-list])]:p-2.5",
    )
    .children(
      today && taskPanel(h, item.tasks, options, item.date),
      dayPanel(
        "habit",
        item.habits.length > 0,
        h.ul.class(today ? "divide-y" : "flex flex-wrap gap-2").children(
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
              .class(today && "py-1")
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
                        h.label
                          .class(
                            "relative flex cursor-pointer items-center gap-2.5 rounded-md hover:bg-accent has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring",
                            today
                              ? "min-h-11 px-3"
                              : "min-h-7 w-7.5 justify-center border p-0.5",
                            compact &&
                              completed &&
                              "border-primary bg-accent text-primary",
                          )
                          .attr("title", habit.name)
                          .children(
                            completionCheckbox(
                              h,
                              `habit-${habit.id}-${date}`,
                              `Complete ${habit.name}`,
                              completed,
                              options.busy,
                              (checked) =>
                                options.act(
                                  Action.CompleteHabit({
                                    id: habit.id,
                                    date,
                                    completed: checked,
                                  }),
                                ),
                              today ? "size-5.5" : "sr-only",
                            ),
                            h.span
                              .class(
                                "grid place-items-center",
                                !(compact && completed) &&
                                  "text-muted-foreground",
                              )
                               .children(HabitIconView(h, habit.icon)),
                            h.span
                              .class(
                                today
                                  ? "min-w-0 text-sm wrap-anywhere"
                                  : "sr-only",
                              )
                              .children(habit.name),
                          ),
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
        h.ul
          .class(calendar ? "grid gap-2" : "grid min-w-0 gap-[0.15rem]")
          .children(
            item.workouts.map((workout) => {
              const total = Math.round(workout.durationMinutes * 60);
              const editor: Editor = {
                kind: "workout",
                id: workout.id,
                fields: {
                  activityType: workout.activityType,
                  status: workout.status,
                  startDate: localDateTime(new Date(workout.startDate)),
                  minutes: String(Math.floor(total / 60)),
                  seconds: String(total % 60),
                  indoor: String(workout.indoor),
                  distance:
                    workout.distanceKilometres === undefined
                      ? ""
                      : String(workout.distanceKilometres),
                  notes: workout.notes ?? "",
                },
              };
              if (calendar)
                return h.li
                  .key(workout.id)
                  .class(
                    "flex items-center justify-between gap-1 rounded-sm border bg-card px-2 py-1 text-xs",
                  )
                  .children(
                    h.div
                      .class("min-w-0 wrap-anywhere")
                      .children(
                        h.small
                          .class("block text-muted-foreground")
                          .children(
                            "Workout · ",
                            h.time
                              .attr("datetime", workout.startDate)
                              .children(
                                new Date(workout.startDate).toLocaleTimeString(
                                  "en",
                                  { hour: "numeric", minute: "2-digit" },
                                ),
                              ),
                          ),
                        h.strong.class("block").children(workout.activityType),
                        h.span
                          .class(badgeClass)
                          .attr("data-status", workout.status)
                          .children(workout.status),
                        h.small
                          .class("block text-muted-foreground")
                          .children(
                            `${formatNumber(workout.durationMinutes)} min${workout.distanceKilometres === undefined ? "" : ` · ${formatNumber(workout.distanceKilometres)} km`}`,
                          ),
                      ),
                     Button(h, {
                       variant: "ghost",
                       size: "icon-sm",
                       class: "shrink-0 [&_svg]:size-3.5",
                       onPress: options.edit(editor),
                     })
                       .attrs({
                         "aria-label": `Edit workout: ${workout.activityType}`,
                       })
                       .children(RecordIcon(h, "edit")),
                  );
              return h.li
                .key(workout.id)
                .class(
                  "flex items-center",
                  layout === "week" && "gap-1 py-[0.15rem]",
                )
                .children(
                  Button(h, {
                    variant: "ghost",
                    class: cn(
                      "h-auto min-w-0 flex-1 flex-wrap justify-start text-start whitespace-normal wrap-anywhere",
                      layout === "week"
                        ? "min-h-6 px-1 py-[0.15rem] text-xs"
                        : "min-h-8 py-[0.35rem]",
                    ),
                    onPress: options.edit(editor),
                  }).children(
                    workout.activityType,
                    h.small
                      .class("text-muted-foreground")
                      .children(
                        compact
                          ? `${formatNumber(workout.durationMinutes)} min`
                          : `${workout.status} · ${formatNumber(workout.durationMinutes)} min${workout.distanceKilometres === undefined ? "" : ` · ${formatNumber(workout.distanceKilometres)} km`}`,
                      ),
                  ),
                );
            }),
          ),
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
