import type { Html } from "effect/ui/html";
import { adjacentDay } from "@/services/timeline/helpers";
import {
  CreateMenu,
  dayPlan,
  recordDropDay,
  type Options,
} from "@/components/records";

export const CalendarView = <Msg>(
  h: Html.H<Msg>,
  month: string,
  today: string,
  options: Options<Msg>,
) => {
  const first = new Date(`${month}-01T12:00`);
  const firstDay = adjacentDay(`${month}-01`, -((first.getDay() + 6) % 7));
  const days = new Map(options.data.days.map((day) => [day.date, day]));
  return h.section.attr("aria-label", "Month calendar").children(
    h.div
      .class("overflow-x-auto [@media(max-width:768px)]:overflow-visible")
      .children(
        h.div
          .class(
            "grid grid-cols-[repeat(7,minmax(120px,1fr))] grid-rows-[auto_repeat(6,minmax(140px,1fr))] gap-px overflow-hidden rounded-t-md border bg-border [@media(max-width:768px)]:grid-cols-1 [@media(max-width:768px)]:grid-rows-none [@media(max-width:768px)]:rounded-none",
          )
          .children(
            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday) =>
              h.strong
                .key(weekday)
                .class(
                  "bg-background p-3 text-center text-[11px] tracking-[0.06em] text-muted-foreground uppercase [@media(max-width:768px)]:hidden",
                )
                .children(weekday),
            ),
            Array.from({ length: 42 }, (_, index) => {
              const key = adjacentDay(firstDay, index);
              const date = new Date(`${key}T12:00`);
              const plan = days.get(key);
               return recordDropDay(h, key, options)
                .key(key)
                .class(
                  "flex min-w-0 flex-col bg-card data-[outside]:bg-background [@media(max-width:768px)]:data-[outside]:hidden",
                )
                .attr("data-outside", key.startsWith(month) ? undefined : "")
                .children(
                  h.header
                    .class("flex items-center justify-between gap-2 p-2 [@media(max-width:768px)]:p-3")
                    .children(
                      h.time
                        .class(
                          "grid size-7 place-items-center text-sm font-medium aria-[current=date]:rounded-full aria-[current=date]:bg-primary aria-[current=date]:text-primary-foreground [@media(max-width:768px)]:size-auto [@media(max-width:768px)]:aria-[current=date]:px-2 [@media(max-width:768px)]:aria-[current=date]:py-1",
                        )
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
                            .class("[@media(max-width:768px)]:hidden")
                            .attr("aria-hidden", "true")
                            .children(String(date.getDate())),
                          h.span
                            .class("hidden [@media(max-width:768px)]:inline")
                            .attr("aria-hidden", "true")
                            .children(
                              date.toLocaleDateString("en", {
                                weekday: "long",
                                month: "short",
                                day: "numeric",
                              }),
                            ),
                        ),
                      CreateMenu(h, options, key, { dayScoped: true }),
                    ),
                   plan && dayPlan(h, plan, options, "compact"),
                );
            }),
          ),
      ),
  );
};
