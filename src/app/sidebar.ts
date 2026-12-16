import { AppBrand } from "@krak-stack/registry/app-brand/html";
import {
  CalendarDays,
  CalendarRange,
  Dumbbell,
  FolderOpen,
  LayoutGrid,
  Sun,
  Wallet,
} from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import { assetsPath } from "@/routes/assets/route";
import { PlannerRoute } from "@/router";

export const labels = {
  dashboard: "Dashboard",
  day: "Day",
  week: "Week",
  calendar: "Calendar",
  workouts: "Workouts",
  budgets: "Budgets",
};

const items = [
    [labels.dashboard, PlannerRoute.dashboard.href(), LayoutGrid],
    [labels.day, PlannerRoute.day.href(), Sun],
    [labels.week, PlannerRoute.week.href(), CalendarRange],
    [labels.calendar, PlannerRoute.calendar.href(), CalendarDays],
    [labels.workouts, PlannerRoute.workouts.href(), Dumbbell],
    [labels.budgets, PlannerRoute.budgets.href(), Wallet],
    ["Assets", assetsPath, FolderOpen],
 ] as const;

export const sidebarGroups = [{
  label: "Planner views",
  items: items.map(([label, href, icon]) => ({ label, href, icon, exact: true })),
}];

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
