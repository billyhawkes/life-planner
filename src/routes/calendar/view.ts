import type { Html } from "effect/ui/html";
import { buttonVariants } from "@/components/effectcn/button";
import { adjacentDay } from "@/services/timeline/helpers";
import { dateKey } from "@/services/workouts/helpers";
import { RecordIcon } from "@/components/record-icon";
import { CreateMenu, dayPlan, type Options } from "@/components/records";
import { PlannerRoute } from "@/router";

export const CalendarView = <Msg>(
  h: Html.H<Msg>,
  month: string,
  today: string,
  options: Options<Msg>,
  search: typeof PlannerRoute.cases.calendar.Type.search,
) => {
  const first = new Date(`${month}-01T12:00`);
  const firstDay = adjacentDay(`${month}-01`, -((first.getDay() + 6) % 7));
  const days = new Map(options.data.days.map((day) => [day.date, day]));
  const monthLink = (offset: -1 | 1) => {
    const previous = offset < 0;
    const date = new Date(first);
    date.setMonth(date.getMonth() + offset);
    return h.a
      .class(buttonVariants({ variant: "outline", size: "sm" }))
      .attrs({
        href: PlannerRoute.calendar.href({
          search: { ...search, month: dateKey(date).slice(0, 7) },
        }),
        "aria-label": previous ? "Previous month" : "Next month",
      })
      .children(
        previous && RecordIcon(h, "previous"),
        previous ? "Previous" : "Next",
        !previous && RecordIcon(h, "next"),
      );
  };
  return h.section
    .class("calendar-panel")
    .attr("aria-label", "Month calendar")
    .children(
      h.header
        .class("calendar-toolbar")
        .children(
          monthLink(-1),
          h.h2.children(
            first.toLocaleDateString("en", { month: "long", year: "numeric" }),
          ),
          monthLink(1),
        ),
      h.div.class("calendar-scroll").children(
        h.div.class("planner-calendar").children(
          ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday) =>
            h.strong.key(weekday).class("calendar-weekday").children(weekday),
          ),
          Array.from({ length: 42 }, (_, index) => {
            const key = adjacentDay(firstDay, index);
            const date = new Date(`${key}T12:00`);
            const plan = days.get(key);
            return h.section
              .key(key)
              .class("calendar-day")
              .attrs({
                "data-day": key,
                "data-outside": key.startsWith(month) ? undefined : "",
              })
              .children(
                h.header.class("calendar-day-heading").children(
                  h.time
                    .attrs({
                      datetime: key,
                      "aria-current": key === today ? "date" : undefined,
                      "aria-label": date.toLocaleDateString("en", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      }),
                    })
                    .children(
                      h.span
                        .class("calendar-day-number")
                        .attr("aria-hidden", "true")
                        .children(String(date.getDate())),
                      h.span
                        .class("calendar-day-label")
                        .attr("aria-hidden", "true")
                        .children(
                          date.toLocaleDateString("en", {
                            weekday: "long",
                            month: "short",
                            day: "numeric",
                          }),
                        ),
                    ),
                  CreateMenu(h, options, key, {
                    scope: `calendar:${key}`,
                    compact: true,
                  }),
                ),
                plan && dayPlan(h, plan, options, "calendar"),
              );
          }),
        ),
      ),
    );
};
