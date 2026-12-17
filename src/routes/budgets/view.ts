import { LayoutGrid, ReceiptText, Wallet } from "@krak-stack/registry/lucide-effect";
import { Loading } from "@krak-stack/registry/loading/html";
import { SidebarPageHeader } from "@krak-stack/registry/sidebar-layout/html";
import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select, Tabs } from "effect/ui/kit";
import { Button } from "@/components/effectcn/button";
import { SelectIcon, SelectItem, SelectItemIndicator, SelectItemText, SelectPopup, SelectPositioner, SelectTrigger, SelectValue } from "@/components/effectcn/select";
import { TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab } from "@/components/effectcn/tabs";
import { PlannerRoute } from "@/router";
import { BudgetQuery, RefreshBudgets } from "@/services/budgets/client";
import { budgetInsightsView, budgetPeriodLabel } from "./insights-chart";
import { BudgetPeriod, BudgetSearch, BudgetTab } from "./route";
import { budgetPeriodOptions } from "./summary";
import { budgetTable } from "./table";

const Metric = Schema.Literals(["spending", "cash-flow"]);
const ChartKind = Schema.Literals(["spending", "spending-by-account", "cash-flow"]);
const LegendFilters = Schema.Struct({
  spending: Schema.optionalKey(Schema.String),
  "spending-by-account": Schema.optionalKey(Schema.String),
  "cash-flow": Schema.optionalKey(Schema.String),
});
const Message = UiSchema.TaggedEnum({
  Tab: { tab: BudgetTab },
  Metric: { metric: Metric },
  Period: { period: BudgetPeriod },
  PeriodMenu: { open: Schema.Boolean },
  Legend: { period: BudgetPeriod, chart: ChartKind, category: Schema.String },
  Retry: {},
});

export const BudgetsView = Html.component({
  name: "BudgetsView",
  restore: false,
  props: Schema.Struct({ search: BudgetSearch, currentMonth: Schema.String }),
  slots: ["accounts"],
  model: Schema.Struct({
    metric: Metric, periodMenuOpen: Schema.Boolean,
    legend: Schema.NullOr(Schema.Struct({ period: BudgetPeriod, filters: LegendFilters })),
  }),
  message: Message,
  queries: { budget: { query: BudgetQuery, restore: false, args: ({ props }) => props.search.tab === "accounts" ? undefined : {} } },
}).make({
  init: () => ({ metric: "spending", periodMenuOpen: false, legend: null }),
  update: {
    Tab: ($, { tab }) => $.run(Router.patchSearch(
      PlannerRoute, PlannerRoute.budgets({ search: $.props.search }), { tab }, { history: "push" },
    ).pipe(Command.asNoop)),
    Metric: ($, { metric }) => $.set({ ...$.model, metric }),
    PeriodMenu: ($, { open }) => $.set({ ...$.model, periodMenuOpen: open }),
    Legend: ($, { period, chart, category }) => {
      const legend = $.model.legend;
      const filters = legend?.period === period ? { ...legend.filters } : {};
      if (filters[chart] === category) delete filters[chart];
      else filters[chart] = category;
      return $.set({ ...$.model, legend: { period, filters } });
    },
    Period: ($, { period }) => $.set({ ...$.model, periodMenuOpen: false }).run(Router.patchSearch(
      PlannerRoute, PlannerRoute.budgets({ search: $.props.search }), { period, month: undefined }, { history: "push" },
    ).pipe(Command.asNoop)),
    Retry: ($) => $.run(RefreshBudgets.make({})),
  },
  view: (h, model) => {
    const { search, currentMonth } = h.props;
    const period = search.period ?? search.month ?? currentMonth.slice(0, 4);
    const result = h.queries.budget;
    const rows = result._tag === "Success" ? result.value : [];
    const items = budgetPeriodOptions(rows, currentMonth, period)
      .map((value) => ({ value, label: budgetPeriodLabel(value) }));
    const overview = h.section.class("grid min-w-0 gap-4").attr("aria-label", "Budget overview").children(
      h.header.class("flex flex-wrap items-center justify-between gap-2").children(
        h.h2.class("text-base font-semibold").children("Budget insights"),
        Select(h, {
          key: "budget-period",
          props: { value: period, items, open: model.periodMenuOpen, alignItemWithTrigger: false },
          onEmit: {
            RequestedOpen: () => Message.PeriodMenu({ open: true }),
            RequestedClose: () => Message.PeriodMenu({ open: false }),
            Picked: ({ value }) => Schema.is(BudgetPeriod)(value) ? Message.Period({ period: value }) : undefined,
            Settled: () => undefined,
          },
          view: (select) => h.div.children(
            SelectTrigger(h, select, { size: "sm" }).attr("aria-label", "Budget period")
              .children(SelectValue(h, select), SelectIcon(h, select)),
            SelectPositioner(h, select)?.children(
              SelectPopup(h, select, { size: "sm" }).children(items.map(({ value, label }) =>
                SelectItem(h, select, { value }).children(
                  SelectItemText(h, select).children(label), SelectItemIndicator(h, select, { value }),
                ))),
            ),
          ),
        }),
      ),
      budgetInsightsView(h, rows, period, model.metric,
        (metric) => Schema.is(Metric)(metric) ? Message.Metric({ metric }) : undefined,
        model.legend?.period === period ? model.legend.filters : {},
        (chart, category) => Message.Legend({ period, chart, category })),
    );
    return h.div.class("grid min-w-0 gap-4").children(
      SidebarPageHeader(h, {
        props: {
          title: "Budgets",
          description: "Review spending and cash flow, and import bank and credit card transactions.",
        },
      }),
      Tabs(h, {
        key: "budget-tabs",
        props: { value: search.tab ?? "overview", tabs: BudgetTab.literals.map((value) => ({ value })) },
        onEmit: { Selected: ({ value }) => Schema.is(BudgetTab)(value) ? Message.Tab({ tab: value }) : undefined },
        view: (tabs) => TabsRoot(h, tabs, { class: "min-w-0" }).children(
          TabsList(h, tabs).attr("aria-label", "Budget views").children(
            TabsTab(h, tabs, { value: "overview" }).children(LayoutGrid(h), "Overview"),
            TabsTab(h, tabs, { value: "log" }).children(ReceiptText(h), "Transactions"),
            TabsTab(h, tabs, { value: "accounts" }).children(Wallet(h), "Accounts"),
            TabsIndicator(h, tabs),
          ),
          TabsPanel(h, tabs, { value: "accounts" })?.children(h.slots.accounts),
          TabsPanel(h, tabs, { value: search.tab === "log" ? "log" : "overview" })?.children(
            result._tag === "Failure" ? h.div.class("flex items-center gap-2").children(
              h.p.attr("role", "alert").children("Could not load transactions."),
              Button(h, { onPress: Message.Retry() }).children("Try again"),
            ) : result._tag !== "Success" ? Loading(h, { props: { variant: "inline", label: "Loading transactions…" } })
              : search.tab === "log" ? budgetTable(h, rows)
                 : overview,
          ),
        ),
      }),
    );
  },
});
