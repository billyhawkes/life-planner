import { Menu } from "effect/ui/kit";
import { Clock, Command as CommandIcon, Dumbbell, FolderOpen, ListTodo, ReceiptText, Sprout, StickyNote, Upload, Wallet } from "@krak-stack/registry/lucide-effect";
import { MenuGroup, MenuItem, MenuLabel, MenuLinkItem, MenuPopup, MenuPositioner, MenuSeparator, MenuTrigger } from "@/components/effectcn/menu";
import type { Html } from "effect/ui/html";
import { RecordIcon } from "@/components/record-icon";
import { formatCalendarDay } from "@/lib/planner-date";
import { createEditor, type Options } from "./records";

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
