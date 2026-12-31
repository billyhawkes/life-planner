import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { RetryTimeline, TimelineQuery } from "@/services/timeline/client";
import { projectTable } from "@/services/timeline/client/components/project-table";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const List = UiSchema.TaggedEnum({ Open: { id: Schema.String }, Retry: {} });

export const ProjectsView = Html.component({
  name: "ProjectsView",
  restore: false,
  model: Schema.Null,
  message: List,
  events: Events,
  queries: {
    timeline: { query: TimelineQuery, args: () => ({ scope: "running" as const }), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    Retry: ($) => $.run(RetryTimeline.make({ scope: "running" })),
  },
  view: (h) => {
    const { timeline } = h.queries;
    if (timeline._tag === "Failure") {
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children("Could not load the timeline."),
        Button(h, { onPress: List.Retry() }).children("Try again"),
      );
    }
    return projectTable(h, timeline._tag === "Success" ? timeline.value.projects : [],
      timeline._tag !== "Success", (id) => List.Open({ id }));
  },
});
