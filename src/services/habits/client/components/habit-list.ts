import { ContextMenu } from "effect/ui/kit";
import { ContextMenuItem, ContextMenuPopup, ContextMenuPositioner } from "@/components/effectcn/context-menu";
import type { Html } from "effect/ui/html";
import { Action, deleteTargetFor, recordKey, type Editor } from "@/lib/editor";
import { LucideIconView } from "@/components/record-icon";
import { recordItem, type Options } from "@/components/records";
import type { HabitOccurrence } from "@/services/habits/schema";

export const habitList = <Msg>(
  h: Html.H<Msg>,
  habits: readonly HabitOccurrence[],
  options: Options<Msg>,
  today: boolean,
) =>
  h.ul.class(today ? "divide-y" : "flex flex-wrap gap-1.5 px-2 py-1").children(
    habits.map(({ habit, date, completed }) => {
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
  );
