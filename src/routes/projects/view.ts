import type { Html } from "effect/ui/html";
import { Button, buttonVariants } from "@/components/effectcn/button";
import { RecordIcon } from "@/components/record-icon";
import { projectEditor, taskPanel, type Options } from "@/components/records";
import { PlannerRoute } from "@/router";
import type { Project } from "@/services/timeline/schema";

export const ProjectView = <Msg>(
  h: Html.H<Msg>,
  project: Project | undefined,
  options: Options<Msg>,
) =>
  h.div.class("grid min-w-0 gap-4").children(
    h.div.class("flex flex-wrap items-center gap-2").children(
      h.a.class(buttonVariants({ variant: "outline", size: "sm" }))
        .attr("href", PlannerRoute.dashboard.href())
        .children(RecordIcon(h, "previous"), "Back to Dashboard"),
      project && !project.archived &&
        Button(h, {
          variant: "outline",
          size: "sm",
          props: { disabled: options.busy },
          onPress: options.edit(projectEditor(project)),
        }).children(RecordIcon(h, "edit"), "Edit project"),
    ),
    project
      ? taskPanel(
          h,
          options.data.tasks.filter((task) => task.projectId === project.id),
          options,
          { projectId: project.id, archived: project.archived },
        )
      : h.p.class("text-muted-foreground").children("Project not found."),
  );
