import { Html } from "effect/ui/html";
import { buttonVariants } from "@/components/effectcn/button";
import { RecordIcon } from "./record-icon";
import { formatCalendarDay, instantMillis } from "@/lib/planner-date";
import { adjacentDay, weekDays } from "@/services/timeline/helpers";
import { adjacentMonth, dayLinks, monthLinks, PlannerRoute, weekLinks } from "@/router";

const dayTitle = (day: string) =>
  formatCalendarDay(day, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
const relativePeriodLabel = (
  date: string,
  current: string,
  step: number,
  labels: { previous: string; current: string; next: string },
  shift = adjacentDay,
) => {
  if (date === current) return labels.current;
  if (date === shift(current, -step)) return labels.previous;
  if (date === shift(current, step)) return labels.next;
};
const weekTitle = (day: string) => {
  const dates = weekDays(day);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).formatRange(instantMillis(dates[0]!), instantMillis(dates[6]!));
};
const monthTitle = (month: string) =>
  formatCalendarDay(`${month}-01`, {
    month: "long",
    year: "numeric",
  });
const periodNavigation = <Msg>(
  h: Html.H<Msg>,
  unit: "day" | "week" | "month",
  links: { earlier: string; later: string },
) =>
  h.nav
    .attr(
      "aria-label",
      {
        day: "Day navigation",
        week: "Week navigation",
        month: "Month navigation",
      }[unit],
    )
    .class("flex shrink-0 items-center gap-1")
    .children(
      (["previous", "next"] as const).map((direction) => {
        const previous = direction === "previous";
        return h.a
          .key(direction)
          .class(
            buttonVariants({
              variant: "outline",
              size: "icon-sm",
            }),
          )
          .attrs({
            href: previous ? links.earlier : links.later,
            "aria-label": `${previous ? "Previous" : "Next"} ${unit}`,
          })
          .children(RecordIcon(h, direction));
      }),
    );

export const plannerPeriod = <Msg>(
  h: Html.H<Msg>,
  route: PlannerRoute,
  today: string,
  day: string,
  weekDay: string,
  month: string,
) =>
  route._tag === "week"
    ? {
        title: weekTitle(weekDay),
        badge: relativePeriodLabel(weekDay, weekDays(today)[0] ?? today, 7, {
          previous: "Last Week",
          current: "This Week",
          next: "Next Week",
        }),
        navigation: periodNavigation(h, "week", weekLinks(weekDay)),
      }
    : route._tag === "day"
      ? {
          title: dayTitle(day),
          badge: relativePeriodLabel(day, today, 1, {
            previous: "Yesterday",
            current: "Today",
            next: "Tomorrow",
          }),
          navigation: periodNavigation(h, "day", dayLinks(day, route.search)),
        }
      : route._tag === "calendar"
        ? {
            title: monthTitle(month),
            badge: relativePeriodLabel(
              month,
              today.slice(0, 7),
              1,
              {
                previous: "Last Month",
                current: "This Month",
                next: "Next Month",
              },
              adjacentMonth,
            ),
            navigation: periodNavigation(h, "month", monthLinks(month, route.search)),
          }
        : undefined;
