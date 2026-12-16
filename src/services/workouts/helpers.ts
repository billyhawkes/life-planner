import { Schema } from "effect";
import { PlannerDay, PlannerMonth } from "@/lib/planner-date";
import { defaultWorkoutActivity, workoutActivity } from "./activities";

const isPlannerDay = Schema.is(PlannerDay);
const isPlannerMonth = Schema.is(PlannerMonth);

export type ViewOptions = {
  readonly view: "dashboard" | "project" | "today" | "week" | "calendar" | "stats" | "menu";
  readonly activity: string;
  readonly range: "all" | "30" | "90" | "365";
  readonly month: string;
  readonly week?: string;
  readonly search: string;
  readonly sort: string;
};

export const readOptions = (
  values: Record<string, string>,
  today = dateKey(new Date()),
): ViewOptions => ({
  view:
    values.view === "stats"
      ? "stats"
      : values.view === "week" ||
          values.view === "calendar" ||
          values.view === "dashboard" ||
          values.view === "project" ||
          values.view === "menu"
        ? values.view
        : "today",
  activity: workoutActivity(values.activity || defaultWorkoutActivity.value).value,
  range:
    values.range === "30" || values.range === "90" || values.range === "365"
      ? values.range
      : "all",
  month: isPlannerMonth(values.month)
    ? values.month
    : today.slice(0, 7),
  week: weekStart(values.week, today),
  search: values.search ?? "",
  sort: values.sort ?? "-startDate",
});

const numberFormatter = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1,
});
export const formatNumber = (value: number) => numberFormatter.format(value);
export const formatPace = (value: number) => {
  const seconds = Math.round(value * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
export const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const weekStart = (value?: string, today = dateKey(new Date())) => {
  const date = new Date(`${isPlannerDay(value) ? value : today}T12:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateKey(date);
};
export const localDateTime = (date: Date) =>
  `${dateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
