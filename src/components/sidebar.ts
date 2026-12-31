import { AppBrand } from "@krak-stack/registry/app-brand/html";
import {
  CalendarDays,
  CalendarRange,
  Dumbbell,
  FolderOpen,
  LayoutGrid,
  ListTodo,
  StickyNote,
  Sun,
  Wallet,
} from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import { assetsPath } from "@/routes/assets/route";
import { PlannerRoute } from "@/router";

export const labels = {
  dashboard: "Dashboard",
  tasks: "Tasks",
  projects: "Projects",
  day: "Day",
  week: "Week",
  calendar: "Calendar",
  notes: "Notes",
  workouts: "Workouts",
  budgets: "Budgets",
};

const groups = [
  ["Planner", [
    [labels.dashboard, PlannerRoute.dashboard.href(), LayoutGrid],
    [labels.day, PlannerRoute.day.href(), Sun],
    [labels.week, PlannerRoute.week.href(), CalendarRange],
    [labels.calendar, PlannerRoute.calendar.href(), CalendarDays],
  ]],
  ["Workspace", [
    ["Assets", assetsPath, FolderOpen],
    [labels.tasks, PlannerRoute.tasks.href(), ListTodo],
    [labels.projects, PlannerRoute.projects.href(), FolderOpen],
    [labels.notes, PlannerRoute.notes.href(), StickyNote],
  ]],
  ["Tools", [
    [labels.budgets, PlannerRoute.budgets.href(), Wallet],
    [labels.workouts, PlannerRoute.workouts.href(), Dumbbell],
  ]],
] as const;

export const sidebarGroups = groups.map(([label, items]) => ({
  label,
  items: items.map(([label, href, icon]) => ({ label, href, icon, exact: label !== labels.notes })),
}));

export const sidebarBrand = <Msg>(h: Html.H<Msg>) =>
  h.a.attrs({
    href: PlannerRoute.dashboard.href(),
    "aria-label": "Life Planner",
  }).children(
    AppBrand(h, {
      props: {
        label: "Life Planner",
        subtitle: "Workspace",
        variant: "sidebar",
        imageSrc: "/icon.svg",
      },
    }),
  );
