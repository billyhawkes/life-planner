import { projectEditor } from "@/services/timeline/client/project-editor";
import { Progress } from "effect/ui/kit";
import { FolderOpen } from "@krak-stack/registry/lucide-effect";
import { ProgressIndicator, ProgressRoot, ProgressTrack } from "@/components/effectcn/progress";
import type { Html } from "effect/ui/html";
import { type Project } from "@/services/timeline/schema";
import { blockMinutes, duration, weeklyMinutes } from "@/services/timeline/helpers";
import { formatNumber } from "@/lib/format-number";
import { panel } from "@/components/panel";
import { addRecord, createEditor, emptyRecords, recordItem, type Options } from "@/components/records";

const projectRecord = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  project: Project,
) => {
  const blocks = options.data.blocks.filter((block) => block.referenceType === "project" && block.referenceId === project.id);
  const daily = project.weeklyGoalMinutes === 0 && project.goalMinutes > 0;
  const minutes = daily
    ? blocks.reduce(
        (sum, block) => sum + blockMinutes(block, day, now, options.timeZone),
        0,
      )
    : weeklyMinutes(blocks, day, now, options.timeZone);
  const target = daily ? project.goalMinutes : project.weeklyGoalMinutes;
  const over = project.goalType === "maximum" && target > 0 && minutes > target;
  return {
    variant: "project" as const,
    size: "large" as const,
    name: project.name,
    id: project.id,
    icon: project.icon,
    status: project.status,
    editor: projectEditor(project),
    detail: h.span
      .class("tabular-nums", over ? "text-destructive" : "text-muted-foreground")
      .children(
        `${daily ? "Day: " : ""}${formatNumber(minutes / 60)}h${target > 0 ? ` / ${formatNumber(target / 60)}h` : ""}`,
      ),
    meter:
      target > 0
        ? Progress(h, {
            key: project.id,
            props: {
              max: target,
              value: minutes,
              valueText: `${duration(minutes)} tracked of ${duration(target)} ${project.goalType}`,
            },
            view: (progress) =>
              ProgressRoot(h, progress, { class: "block" })
                .attr("aria-label", `${project.name} ${daily ? "daily" : "weekly"} target`)
                .children(
                  ProgressTrack(h, progress, {
                    class: "bg-muted ring-1 ring-border ring-inset",
                  }).children(
                    ProgressIndicator(h, progress, {
                      class: over ? "bg-destructive" : "bg-[color:var(--goal-color)]",
                    }),
                  ),
                ),
          })
        : undefined,
  };
};

export const projects = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
) => {
  const active = options.data.projects.filter((project) => !project.archived);
  const add = addRecord(
    h,
    options,
    createEditor("project", day),
    "Add project",
    { primary: active.length === 0 },
  );
  return panel(
    h,
    "Projects",
    active.length === 0
      ? emptyRecords(h, {
          icon: "clock",
          title: "No projects yet",
          description: "Add something you want to work on or track time for.",
          action: add,
        })
      : h.ul.class("divide-y").children(
          active.map((project) =>
            h.li.key(project.id).attr("style", `--goal-color:${project.color}`).children(
              recordItem(h, options, projectRecord(h, day, now, options, project)),
            ),
          ),
        ),
    { icon: FolderOpen, action: active.length > 0 ? add : undefined },
  );
};
