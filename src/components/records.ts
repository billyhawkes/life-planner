import {
  Button as KitButton,
  Checkbox,
  ContextMenu,
  Menu,
  Progress,
} from "effect/ui/kit";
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
import { RecordIcon } from "./record-icon";
import { panelClass } from "./panel";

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
};

export const createEditor = (
  kind: Editor["kind"],
  day: string,
  labelId = "",
): Editor => ({
  kind,
  id: null,
  fields: {
    task: { title: "", date: day },
    habit: { icon: "circle-check", startDate: day },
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
  { dashboard = false }: { dashboard?: boolean } = {},
) => {
  const key = "create:header";
  const items = createItems
    .filter(({ value }) => value !== "goal" || dashboard)
    .map((item) => ({
      ...item,
      disabled: item.value === "block" && !options.data.labels.length,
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
                options.data.labels[0]?.id,
              ),
            );
        }
      }
    },
    view: (menu) =>
      h.div.class("create-menu").children(
        MenuTrigger(h, menu).children(RecordIcon(h, "plus"), "Create"),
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

const recordDelete = <Msg>(
  h: Html.H<Msg>,
  editor: Editor,
  options: Options<Msg>,
) => {
  const target = deleteTargetFor(editor);
  if (!target) return undefined;
  return Button(h, {
    variant: "ghost",
    size: "icon-sm",
    class: "record-delete",
    props: { disabled: options.busy },
    onPress: options.remove(target),
  })
    .attrs({
      "aria-label": `Delete ${editor.kind}: ${editor.fields.title}`,
    })
    .children(
      h.svg
        .attrs({
          viewBox: "0 0 24 24",
          width: "16",
          height: "16",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.7",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
        })
        .children(
          h.path.attr("d", "M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6"),
        ),
    );
};

const completionCheckbox = <Msg>(
  h: Html.H<Msg>,
  key: string,
  label: string,
  checked: boolean,
  disabled: boolean,
  change: (checked: boolean) => Msg,
) =>
  Checkbox(h, {
    key,
    props: { checked, disabled },
    onEmit: { Toggled: ({ checked }) => change(checked) },
    view: (checkbox) =>
      CheckboxRoot(h, checkbox)
        .attr("aria-label", label)
        .children(CheckboxIndicator(h, checkbox)),
  });

export const tasks = <Msg>(
  h: Html.H<Msg>,
  items: Day["tasks"],
  options: Options<Msg>,
  compact = false,
) =>
  h.ul.class("task-list").children(
    items.map((task) => {
      const editor: Editor = {
        kind: "task",
        id: task.id,
        fields: { title: task.title, date: task.date ?? "", notes: task.notes },
      };
      return h.li
        .key(task.id)
        .class(
          "task-row",
          compact && "compact",
          task.completed && "is-complete",
          !compact && !!task.notes && "has-notes",
        )
        .children(
          h.label
            .class("task-toggle")
            .children(
              completionCheckbox(
                h,
                `task-${task.id}`,
                `Complete ${task.title}`,
                task.completed,
                options.busy,
                (completed) =>
                  options.act(Action.CompleteTask({ id: task.id, completed })),
              ),
            ),
          Button(h, { onPress: options.edit(editor) })
            .class("task-edit")
            .attr("aria-label", task.title)
            .children(
              h.span
                .class("task-text")
                .children(
                  h.span.class("task-title").children(task.title),
                  !compact &&
                    task.notes &&
                    h.small
                      .class("task-notes")
                      .attr("title", task.notes)
                      .children(task.notes),
                ),
              !compact &&
                task.date &&
                h.time
                  .class("task-date")
                  .attr("datetime", task.date)
                  .children(
                    RecordIcon(h, "calendar"),
                    new Date(`${task.date}T12:00`).toLocaleDateString("en", {
                      month: "short",
                      day: "numeric",
                    }),
                  ),
            ),
          recordDelete(h, editor, options),
        );
    }),
  );

export const goals = <Msg>(h: Html.H<Msg>, options: Options<Msg>) =>
  options.data.goals.length === 0
    ? h.p.class("record-empty").children("What would you like to work toward?")
    : h.ul.class("goal-list").children(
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
            .class("goal-row")
            .children(
              h.label.class("task-toggle").children(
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
                .class("task-edit")
                .attr("aria-label", goal.title)
                .children(
                  h.span
                    .class("task-text")
                    .children(
                      h.span.class("task-title").children(goal.title),
                      goal.notes &&
                        h.small
                          .class("task-notes")
                          .attr("title", goal.notes)
                          .children(goal.notes),
                    ),
                  h.span
                    .class("badge goal-status")
                    .attr("data-status", goal.status)
                    .children(goalStatuses[goal.status]),
                ),
              recordDelete(h, editor, options),
            );
        }),
      );

export const dayPlan = <Msg>(
  h: Html.H<Msg>,
  item: Day,
  options: Options<Msg>,
  layout: "today" | "week" | "calendar",
) => {
  const today = layout === "today";
  const calendar = layout === "calendar";
  const compact = !today;
  return h.div.class("day-plan").children(
    item.tasks.length > 0 &&
      (today
        ? h.section
            .class(panelClass, "today-records")
            .attr("data-slot", "today-records")
            .children(h.h3.children("Tasks"), tasks(h, item.tasks, options))
        : tasks(h, item.tasks, options, compact)),
    item.habits.length > 0 &&
      h.section
        .class(today && panelClass, today && "today-records")
        .attr("data-slot", today ? "today-records" : undefined)
        .children(
          today && h.h3.children("Habits"),
          h.ul.class(today ? "today-habit-list" : "habit-controls").children(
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
              return h.li.key(habit.id).children(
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
                      .trigger(
                        h.div.class(
                          "habit-control",
                          !today && "compact",
                          completed && "is-complete",
                        ),
                      )
                      .children(
                        h.label
                          .class("habit-toggle")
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
                            ),
                            h.span
                              .class("habit-symbol")
                              .children(RecordIcon(h, habit.icon)),
                            h.span.class("habit-name").children(habit.name),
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
    item.workouts.length > 0 &&
      h.ul
        .class(calendar ? "calendar-workouts" : "item-group planner-records")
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
                .class("calendar-workout")
                .children(
                  h.div
                    .class("calendar-workout-copy")
                    .children(
                      h.small.children(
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
                      h.strong.children(workout.activityType),
                      h.span
                        .class("badge")
                        .attr("data-status", workout.status)
                        .children(workout.status),
                      h.small.children(
                        `${formatNumber(workout.durationMinutes)} min${workout.distanceKilometres === undefined ? "" : ` · ${formatNumber(workout.distanceKilometres)} km`}`,
                      ),
                    ),
                  h.div.class("calendar-workout-actions").children(
                    Button(h, {
                      variant: "ghost",
                      size: "icon-sm",
                      onPress: options.edit(editor),
                    })
                      .attrs({
                        "aria-label": `Edit workout: ${workout.activityType}`,
                      })
                      .children(RecordIcon(h, "edit")),
                    recordDelete(h, editor, options),
                  ),
                );
            return h.li
              .key(workout.id)
              .class("item")
              .attr("data-size", "xs")
              .children(
                Button(h, {
                  variant: "ghost",
                  class: "workout-edit",
                  onPress: options.edit(editor),
                }).children(
                  workout.activityType,
                  h.small.children(
                    compact
                      ? `${formatNumber(workout.durationMinutes)} min`
                      : `${workout.status} · ${formatNumber(workout.durationMinutes)} min${workout.distanceKilometres === undefined ? "" : ` · ${formatNumber(workout.distanceKilometres)} km`}`,
                  ),
                ),
              );
          }),
        ),
    !compact &&
      item.tasks.length + item.habits.length + item.workouts.length === 0 &&
      h.p.children("Nothing scheduled."),
  );
};

export const todayPlans = <Msg>(
  h: Html.H<Msg>,
  items: readonly Day[],
  options: Options<Msg>,
) =>
  h.div.class("item-group").children(
    items.map((item) =>
      h.section
        .key(item.date)
        .class("today-plan")
        .attr("data-day", item.date)
        .attr("data-size", "sm")
        .children(
          h.header.children(
            h.h2.children(
              new Date(`${item.date}T12:00`).toLocaleDateString("en", {
                weekday: "long",
                month: "short",
                day: "numeric",
              }),
            ),
          ),
          dayPlan(h, item, options, "today"),
        ),
    ),
  );

export const timeGoals = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) =>
  h.ul.class("time-goal-list").children(
    options.data.labels.map((label) => {
      const blocks = options.data.blocks.filter(
        (block) => block.labelId === label.id,
      );
      const daily = blocks.reduce(
        (sum, block) => sum + blockMinutes(block, day, now, options.timeZone),
        0,
      );
      const weekly = weeklyMinutes(blocks, day, now, options.timeZone);
      const period = (
        name: "Today" | "This week",
        minutes: number,
        target: number,
      ) =>
        h.div
          .class(
            "time-goal-period",
            label.goalType === "maximum" &&
              target > 0 &&
              minutes > target &&
              "is-over-maximum",
          )
          .children(
            h.span.children(name),
            target > 0 &&
              Progress(h, {
                key: `${label.id}-${name}`,
                props: {
                  max: target,
                  value: minutes,
                  valueText: `${duration(minutes)} tracked of ${duration(target)} ${label.goalType}`,
                },
                view: (progress) =>
                  ProgressRoot(h, progress, {
                    size: "sm",
                    class: "min-w-0 flex-1",
                  })
                    .attrs({
                      "aria-label": `${label.name} ${name === "Today" ? "daily" : "weekly"} goal`,
                    })
                    .children(
                      ProgressTrack(h, progress).children(
                        ProgressIndicator(h, progress),
                      ),
                    ),
              }),
            h.span.children(
              `${duration(minutes)}${target > 0 ? ` / ${duration(target)}` : ""}`,
            ),
          );
      return h.li
        .key(label.id)
        .class("time-goal-row")
        .children(
          Button(h, {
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
          })
            .class("task-edit time-goal-edit")
            .attr("aria-label", label.name)
            .children(
              h.span
                .class("time-goal-dot")
                .style({ backgroundColor: label.color })
                .attr("aria-hidden", "true"),
              h.span.class("task-title").children(label.name),
              RecordIcon(h, "edit"),
            ),
          h.div
            .class("time-goal-periods")
            .children(
              period("Today", daily, label.goalMinutes),
              period("This week", weekly, label.weeklyGoalMinutes),
            ),
        );
    }),
  );
