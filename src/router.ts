import { Route } from "effect/ui";
import { DateTime } from "effect";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { AssetsRoute } from "./routes/assets/route";
import { CalendarRoute } from "./routes/calendar/route";
import { DashboardRoute } from "./routes/dashboard/route";
import { DayRoute } from "./routes/day/route";
import { NoteRoute, NotesRoute } from "./routes/notes/route";
import { ProjectRoute, ProjectsRoute } from "./routes/projects/route";
import { TaskRoute, TasksRoute } from "./routes/tasks/route";
import { WorkoutsRoute } from "./routes/workouts/route";
import { BudgetImportRoute, BudgetsRoute } from "./routes/budgets/route";
import { WeekRoute } from "./routes/week/route";

const plannerPages = {
  dashboard: DashboardRoute,
  day: DayRoute,
  week: WeekRoute,
  calendar: CalendarRoute,
  notes: NotesRoute,
  note: NoteRoute,
  tasks: TasksRoute,
  task: TaskRoute,
  workouts: WorkoutsRoute,
  budgets: BudgetsRoute,
  budgetImport: BudgetImportRoute,
  projects: ProjectsRoute,
  project: ProjectRoute,
};
export const PlannerNavigation = Route.union(plannerPages);
export const PlannerRoute = Route.union({ ...plannerPages, assets: AssetsRoute });
export type PlannerRoute = typeof PlannerRoute.Type;

// The optional intake layer registers /assets separately.
export const plannerPaths = Object.values(PlannerNavigation.routes).map(
  ({ path }) => path,
);

export const dayLinks = (
  day: string,
  search: typeof PlannerRoute.cases.day.Type.search,
) => {
  const link = (offset: -1 | 1) =>
    PlannerRoute.day.href({
      search: { ...search, day: adjacentDay(day, offset) },
    });
  return { earlier: link(-1), later: link(1) };
};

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

export const adjacentMonth = (month: string, offset: number) =>
  DateTime.formatIsoDate(
    DateTime.add(DateTime.makeUnsafe(`${month}-01`), { months: offset }),
  ).slice(0, 7);

export const monthLinks = (
  month: string,
  search: typeof PlannerRoute.cases.calendar.Type.search,
) => {
  const link = (offset: -1 | 1) =>
    PlannerRoute.calendar.href({
      search: { ...search, month: adjacentMonth(month, offset) },
    });
  return { earlier: link(-1), later: link(1) };
};
