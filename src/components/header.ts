import { FolderOpen } from "@krak-stack/registry/lucide-effect";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/effectcn/breadcrumb";
import { Button } from "@/components/effectcn/button";
import { LucideIconView, RecordIcon } from "@/components/record-icon";
import { CreateMenu } from "@/components/create-menu";
import { instantMillis } from "@/lib/planner-date";
import { PlannerRoute } from "@/router";
import { Action } from "@/lib/editor";
import { ApplyTheme } from "@/lib/theme";
import { labels } from "./sidebar";
import { AppDef, Message, type PlannerModel } from "@/planner-model";
import { type PageData } from "./page-data";
import { plannerPeriod } from "@/components/period-navigation";

export const headerActions = AppDef.fragment((h, model: PlannerModel, page: PageData) => {
  const {
    today,
    day,
    month,
    weekDay,
    opts,
    session,
    project,
    projectDraft,
    noteId,
    noteDraft,
    note,
    taskDraft,
    pageTask,
  } = page;
  const { allTasks, data } = opts;
  const view = model.route._tag;
  const period = plannerPeriod(h, model.route, today, day, weekDay, month);
  const trackingLabel =
    (session?.referenceType === "task"
      ? allTasks.find((task) => task.id === session.referenceId)?.title
      : data.projects.find((project) => project.id === session?.referenceId)?.name) ?? "Time tracking";
  const elapsed = session ? Math.max(0, Math.floor((model.now - instantMillis(session.startTime)) / 1000)) : 0;
  const weekSelectedDay = model.route._tag === "week" ? (model.route.search.week ?? today) : today;
  const route = model.route;
  const pageHeader: { title: string; parent?: { label: string; href: string } } = PlannerRoute.match(route, {
    dashboard: () => ({ title: labels.dashboard }),
    tasks: () => ({ title: labels.tasks }),
    projects: () => ({ title: labels.projects }),
    day: () => ({ title: period?.title ?? labels.day, parent: { label: labels.day, href: PlannerRoute.day.href() } }),
    week: () => ({
      title: period?.title ?? labels.week,
      parent: { label: labels.week, href: PlannerRoute.week.href() },
    }),
    calendar: () => ({
      title: period?.title ?? labels.calendar,
      parent: { label: labels.calendar, href: PlannerRoute.calendar.href() },
    }),
    project: () => ({
      title: (projectDraft?.name ?? project?.name)?.trim() || "Project",
      parent: { label: labels.projects, href: PlannerRoute.projects.href() },
    }),
    notes: () => ({ title: labels.notes }),
    note: () => ({
      title: noteId === null ? "New note" : (noteDraft?.name ?? note?.name)?.trim() || "Note",
      parent: { label: labels.notes, href: PlannerRoute.notes.href() },
    }),
    task: () => ({
      title: (taskDraft?.title ?? pageTask?.title)?.trim() || "Task",
      parent: { label: labels.tasks, href: PlannerRoute.tasks.href() },
    }),
    workouts: () => ({ title: labels.workouts }),
    assets: () => ({ title: "Assets" }),
    budgets: () => ({ title: labels.budgets }),
    budgetImport: ({ search: { accountId: _accountId, assetId: _assetId, ...search } }) => ({
      title: "Import statement",
      parent: { label: labels.budgets, href: PlannerRoute.budgets.href({ search }) },
    }),
  });
  const statementAction =
    route._tag === "budgetImport" ? (route.search.assetId ? "Choose another statement" : "Choose statement") : null;
  const heading = h.h1
    .class("min-w-0 truncate text-sm font-semibold text-foreground sm:text-base")
    .attrs({ title: pageHeader.title, "aria-current": pageHeader.parent ? "page" : undefined })
    .children(pageHeader.title);
  const createDay =
    view === "week" ? weekSelectedDay : view === "calendar" && !today.startsWith(month) ? `${month}-01` : day;
  return [
    h.div
      .class("flex min-w-0 flex-[1_1_10rem] items-center gap-2")
      .children(
        pageHeader.parent
          ? Breadcrumb(h, { class: "min-w-0" }).children(
              BreadcrumbList(h, { class: "flex-nowrap gap-1 text-sm sm:gap-1.5 sm:text-base" }).children(
                BreadcrumbItem(h, { class: "shrink-0" }).children(
                  BreadcrumbLink(h, { href: pageHeader.parent.href }).children(pageHeader.parent.label),
                ),
                BreadcrumbSeparator(h),
                BreadcrumbItem(h, { class: "min-w-0 gap-2" }).children(
                  project &&
                    h.span
                      .class("shrink-0 text-muted-foreground")
                      .attr("aria-hidden", "true")
                      .children(LucideIconView(h, project.icon)),
                  heading,
                ),
              ),
            )
          : heading,
        period?.badge &&
          h.span
            .class("hidden shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground lg:inline")
            .children(period.badge),
        period?.navigation,
      ),
    h.div
      .class("ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2")
      .onMount(ApplyTheme({ theme: model.theme }))
      .children(
        statementAction &&
          Button(h, {
            variant: "outline",
            size: "icon-sm",
            props: { disabled: h.reads.budget.busy },
            onPress: Message.CreateBudget({ kind: "statement" }),
          })
            .attrs({ "aria-haspopup": "dialog", "aria-label": statementAction, title: statementAction })
            .children(FolderOpen(h)),
        session &&
          h.div
            .class("flex h-8.5 min-w-0 items-center gap-1 rounded-md bg-brand-wash pe-1 ps-2 sm:gap-2 sm:ps-3")
            .attr("role", "group")
            .attr("aria-label", "Running timer")
            .children(
              h.span
                .class("max-w-12 truncate text-xs font-semibold min-[390px]:max-w-24 sm:max-w-48 sm:text-sm")
                .attr("title", trackingLabel)
                .children(trackingLabel),
              h.span
                .class("shrink-0 text-sm font-medium text-brand tabular-nums")
                .attr("role", "timer")
                .children(
                  `${Math.floor(elapsed / 3600)}:${String(Math.floor(elapsed / 60) % 60).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`,
                ),
              h.div.class("flex shrink-0 items-center").children(
                Button(h, {
                  variant: "ghost",
                  size: "icon-sm",
                  props: { disabled: model.busy },
                  onPress: opts.act(Action.Stop({ id: session.id })),
                })
                  .attrs({
                    "aria-label": "Stop and save timer",
                    title: "Stop and save",
                  })
                  .children(RecordIcon(h, "stop")),
                Button(h, {
                  variant: "ghost",
                  size: "icon-sm",
                  props: { disabled: model.busy },
                  onPress: Message.TimerCancelRequested({ id: session.id }),
                })
                  .attrs({
                    "aria-label": "Cancel timer",
                    title: "Cancel timer",
                  })
                  .children(RecordIcon(h, "close")),
              ),
            ),
        CreateMenu(h, opts, createDay, {
          dashboard: view === "dashboard",
          projectId: project && !project.archived ? project.id : undefined,
          budgetAction: (kind) => Message.CreateBudget({ kind }),
          assetUploadHref: PlannerRoute.assets.href({ search: { upload: "1" } }),
        }),
      ),
  ];
});
