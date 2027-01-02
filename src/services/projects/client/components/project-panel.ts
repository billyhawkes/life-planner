import { projectEditor } from "@/services/projects/client/project-editor";
import { projectTaskProgress } from "../task-progress";
import { Progress } from "effect/ui/kit";
import { FolderOpen } from "@krak-stack/registry/lucide-effect";
import { ProgressIndicator, ProgressRoot, ProgressTrack } from "@/components/effectcn/progress";
import type { Html } from "effect/ui/html";
import { type Project } from "@/services/projects/schema";
import { blockMinutes, duration, weeklyMinutes } from "@/services/timeline/helpers";
import { formatNumber } from "@/lib/format-number";
import { panel } from "@/components/panel";
import { addRecord, createEditor, emptyRecords, recordItem, type Options } from "@/components/records";

const projectMeter = <Msg>(h: Html.H<Msg>, options: {
  key: string;
  name: string;
  label: string;
  summary: string;
  value: number;
  max: number;
  valueText: string;
  over?: boolean;
}) => Progress(h, {
  key: options.key,
  props: { max: options.max, value: options.value, valueText: options.valueText },
  view: (progress) =>
    ProgressRoot(h, progress, { size: "sm", class: "gap-y-1" })
      .attr("aria-label", options.name)
      .children(
        h.small.class("text-muted-foreground").children(options.label),
        h.small.class("tabular-nums", options.over ? "text-destructive" : "text-muted-foreground")
          .children(options.summary),
        ProgressTrack(h, progress, { class: "bg-muted ring-1 ring-border ring-inset" })
          .children(ProgressIndicator(h, progress, {
            class: options.over ? "bg-destructive" : "bg-[color:var(--goal-color)]",
          })),
      ),
});

const projectRecord = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  project: Project,
  tasks: { total: number; open: number } | undefined,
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
  const openLabel = `${tasks?.open ?? 0} open ${tasks?.open === 1 ? "task" : "tasks"}`;
  const tracked = `${formatNumber(minutes / 60)}h`;
  return {
    variant: "project" as const,
    size: "large" as const,
    name: project.name,
    id: project.id,
    icon: project.icon,
    status: project.status,
    editor: projectEditor(project),
    detail: target === 0 && h.span.class("tabular-nums text-muted-foreground").children(tracked),
    meter: target > 0 || (tasks && tasks.total > 0)
      ? h.div.class("grid gap-2").children(
          target > 0 && projectMeter(h, {
            key: project.id,
            name: `${project.name} ${daily ? "daily" : "weekly"} target`,
            label: `${daily ? "Daily" : "Weekly"} ${project.goalType === "maximum" ? "limit" : "minimum"}`,
            summary: `${tracked} / ${formatNumber(target / 60)}h`,
            max: target,
            value: minutes,
            valueText: `${duration(minutes)} tracked of ${duration(target)} ${project.goalType}`,
            over,
          }),
          tasks && tasks.total > 0 && projectMeter(h, {
            key: `tasks:${project.id}`,
            name: `${project.name} task completion`,
            label: openLabel,
            summary: `${tasks.total - tasks.open} / ${tasks.total} done`,
            max: tasks.total,
            value: tasks.total - tasks.open,
            valueText: `${tasks.total - tasks.open} of ${tasks.total} completed, ${openLabel}`,
          }),
        )
      : undefined,
  };
};

export const projects = <Msg>(
  h: Html.H<Msg>,
  day: string,
  now: number,
  options: Options<Msg>,
  tasksReady: boolean,
) => {
  const progress = tasksReady ? projectTaskProgress(options.allTasks) : undefined;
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
              recordItem(h, options, projectRecord(h, day, now, options, project, progress?.(project.id))),
            ),
          ),
        ),
    { icon: FolderOpen, action: active.length > 0 ? add : undefined },
  );
};
