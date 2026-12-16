import { LayoutGrid, ReceiptText, Wallet } from "@krak-stack/registry/lucide-effect";
import { Loading } from "@krak-stack/registry/loading/html";
import { SidebarPageHeader } from "@krak-stack/registry/sidebar-layout/html";
import { StatsCard } from "@krak-stack/registry/stats-card/html";
import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tabs } from "effect/ui/kit";
import { Button, buttonVariants } from "@/components/effectcn/button";
import { TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab } from "@/components/effectcn/tabs";
import { adjacentMonth, PlannerRoute } from "@/router";
import { BudgetQuery, RefreshBudgets } from "@/services/budgets/client";
import { BudgetSearch, BudgetTab } from "./route";
import { budgetSummary } from "./summary";
import { budgetTable, dollars } from "./table";

const Message = UiSchema.TaggedEnum({
  Tab: { tab: BudgetTab },
  Retry: {},
});

export const BudgetsView = Html.component({
  name: "BudgetsView",
  restore: false,
  props: Schema.Struct({ search: BudgetSearch, currentMonth: Schema.String }),
  slots: ["accounts"],
  model: Schema.Null,
  message: Message,
  queries: { budget: { query: BudgetQuery, restore: false, args: ({ props }) => props.search.tab === "accounts" ? undefined : {} } },
}).make({
  init: () => null,
  update: {
    Tab: ($, { tab }) => $.run(Router.patchSearch(
      PlannerRoute, PlannerRoute.budgets({ search: $.props.search }), { tab }, { history: "push" },
    ).pipe(Command.asNoop)),
    Retry: ($) => $.run(RefreshBudgets.make({})),
  },
  view: (h) => {
    const { search, currentMonth } = h.props;
    const month = search.month ?? currentMonth;
    const monthTitle = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
    const result = h.queries.budget;
    const rows = result._tag === "Success" ? result.value : [];
    const totals = budgetSummary(rows, month);
    const monthLink = (offset: -1 | 1) => PlannerRoute.budgets.href({ search: { ...search, month: adjacentMonth(month, offset) } });
    const overview = h.section.class("grid gap-4").children(
      h.nav.class("flex flex-wrap items-center gap-2").attr("aria-label", "Budget month").children(
        h.a.class(buttonVariants({ variant: "outline", size: "sm" })).attr("href", monthLink(-1)).children("Previous month"),
        h.h2.class("px-1 text-base font-semibold").children(monthTitle),
        h.a.class(buttonVariants({ variant: "outline", size: "sm" })).attr("href", monthLink(1)).children("Next month"),
      ),
      totals.count === 0 ? h.p.class("text-muted-foreground").children("No transactions for this month.") :
        h.div.class("grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4").children(
          ([
            ["Income", totals.income, "Classified income"],
            ["Spending", totals.spending, "Expenses after refunds"],
            ["Net cash flow", totals.net, "Income minus spending"],
            ["Investment contributions", totals.contributions, "Excluded from cash flow"],
            ["Investment withdrawals", totals.withdrawals, "Excluded from cash flow"],
          ] as const).map(([title, cents, description]) => StatsCard(h, {
            key: title, props: { title, value: dollars(cents), description, size: "sm" },
          })),
        ),
      totals.unclassified > 0 && h.p.class("text-sm text-muted-foreground").children(
        `${totals.unclassified} ${totals.unclassified === 1 ? "transaction needs review and is" : "transactions need review and are"} not counted in totals.`,
      ),
    );
    return h.div.class("grid min-w-0 gap-4").children(
      SidebarPageHeader(h, {
        props: {
          title: "Budgets",
          description: "Review monthly cash flow and import bank and credit card transactions.",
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
              : search.tab === "log" ? budgetTable(h, rows) : overview,
          ),
        ),
      }),
    );
  },
});
