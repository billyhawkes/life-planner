import { Route } from "effect/ui";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { dateKey } from "@/services/workouts/helpers";
import { CalendarRoute } from "./routes/calendar/route";
import { DashboardRoute } from "./routes/dashboard/route";
import { MenuRoute } from "./routes/menu/route";
import { StatsRoute } from "./routes/stats/route";
import { TodayRoute } from "./routes/today/route";
import { WeekRoute } from "./routes/week/route";

export const PlannerRoute = Route.union({
  dashboard: DashboardRoute,
  today: TodayRoute,
  week: WeekRoute,
  calendar: CalendarRoute,
  stats: StatsRoute,
  menu: MenuRoute,
});
export type PlannerRoute = typeof PlannerRoute.Type;

export const plannerPaths = Object.values(PlannerRoute.routes).map(
  ({ path }) => path,
);

export const weekLinks = (day: string) => {
  const monday = weekDays(day)[0] ?? day;
  return {
    earlier: PlannerRoute.week.href({
      search: { week: adjacentDay(monday, -7) },
    }),
    later: PlannerRoute.week.href({
      search: { week: adjacentDay(monday, 7) },
    }),
  };
};

export const monthLinks = (
  month: string,
  search: typeof PlannerRoute.cases.calendar.Type.search,
) => {
  const link = (offset: -1 | 1) => {
    const date = new Date(`${month}-01T12:00`);
    date.setMonth(date.getMonth() + offset);
    return PlannerRoute.calendar.href({
      search: { ...search, month: dateKey(date).slice(0, 7) },
    });
  };
  return { earlier: link(-1), later: link(1) };
};
