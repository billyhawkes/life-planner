import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { RetryTasks, TaskQuery } from "@/services/tasks/client";
import { RetryTimeline, TimelineQuery } from "@/services/timeline/client";
import { Button } from "@/components/effectcn/button";
import { taskTable } from "@/services/tasks/client/components/table";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const List = UiSchema.TaggedEnum({ Open: { id: Schema.String }, RetryTasks: {}, RetryTimeline: {} });

export const TasksView = Html.component({
  name: "TasksView",
  restore: false,
  model: Schema.Null,
  message: List,
  events: Events,
  queries: {
    tasks: { query: TaskQuery, args: () => ({}), restore: false },
    timeline: { query: TimelineQuery, args: () => ({ scope: "running" as const }), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    RetryTasks: ($) => $.run(RetryTasks.make({})),
    RetryTimeline: ($) => $.run(RetryTimeline.make({ scope: "running" })),
  },
  view: (h) => {
    const { tasks, timeline } = h.queries;
    if (tasks._tag === "Failure" || timeline._tag === "Failure") {
      const failed = tasks._tag === "Failure";
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children(failed ? "Could not load tasks." : "Could not load the timeline."),
        Button(h, { onPress: failed ? List.RetryTasks() : List.RetryTimeline() }).children("Try again"),
      );
    }
    return taskTable(h, tasks._tag === "Success" ? tasks.value : [],
      timeline._tag === "Success" ? timeline.value.projects : [],
      tasks._tag !== "Success" || timeline._tag !== "Success", (id) => List.Open({ id }));
  },
});
