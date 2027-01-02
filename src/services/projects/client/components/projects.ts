import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { RetryProjects, ProjectQuery } from "@/services/projects/client";
import { TaskQuery } from "@/services/tasks/client";
import { projectTable } from "@/services/projects/client/components/project-table";

const Events = UiSchema.TaggedEnum({ Open: { id: Schema.String } });
const List = UiSchema.TaggedEnum({ Open: { id: Schema.String }, Retry: {} });

export const ProjectsView = Html.component({
  name: "ProjectsView",
  restore: false,
  model: Schema.Null,
  message: List,
  events: Events,
  queries: {
    tasks: { query: TaskQuery, args: () => ({}), restore: false },
    projects: { query: ProjectQuery, args: () => ({}), restore: false },
  },
}).make({
  init: () => null,
  update: {
    Open: ($, { id }) => $.emit(Events.Open({ id })),
    Retry: ($) => $.run(RetryProjects.make({})),
  },
  view: (h) => {
    const { projects, tasks } = h.queries;
    if (projects._tag === "Failure") {
      return h.div.class("flex flex-wrap items-center gap-3").children(
        h.p.attr("role", "alert").children("Could not load projects."),
        Button(h, { onPress: List.Retry() }).children("Try again"),
      );
    }
    return projectTable(h, projects._tag === "Success" ? projects.value : [],
      tasks._tag === "Success" ? tasks.value : undefined,
      projects._tag !== "Success", (id) => List.Open({ id }));
  },
});
