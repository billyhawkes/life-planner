import { DataTable, type DataTableColumn } from "@krak-stack/registry/data-table/html";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Briefcase, Bus, CircleHelp, Film, HeartPulse,
  House, Landmark, Pencil, Percent, Plane, Repeat, ShoppingBag, ShoppingBasket, Tag, Tags,
  Terminal, TrendingDown, TrendingUp, Undo2, Utensils, Zap,
} from "@krak-stack/registry/lucide-effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { budgetCategories, type BudgetPreview, type BudgetTransaction, TransactionType } from "@/services/budgets/schema";

export const transactionLabels: Record<typeof TransactionType.Type, string> = {
  unclassified: "Needs review",
  income: "Income",
  expense: "Expense",
  refund: "Refund",
  transfer: "Transfer",
  "investment-contribution": "Investment contribution",
  "investment-withdrawal": "Investment withdrawal",
};

const transactionBadges = {
  unclassified: { icon: CircleHelp, variant: "outline" },
  income: { icon: ArrowDownLeft, variant: "success" },
  expense: { icon: ArrowUpRight, variant: "destructive" },
  refund: { icon: Undo2, variant: "success" },
  transfer: { icon: ArrowLeftRight, variant: "info" },
  "investment-contribution": { icon: TrendingUp, variant: "info" },
  "investment-withdrawal": { icon: TrendingDown, variant: "info" },
} as const satisfies Record<typeof TransactionType.Type, { icon: typeof Tag; variant: string }>;

const typeColumn = {
  id: "type", headerName: "Type", type: "text", display: "badge",
  typeOptions: {
    options: TransactionType.literals.map((type) => ({
      value: transactionLabels[type], ...transactionBadges[type],
    })),
  },
} satisfies DataTableColumn;

const cad = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
export const dollars = (cents: number) => cad.format(cents / 100);

const categoryIcons = {
  Groceries: ShoppingBasket, Dining: Utensils, Transport: Bus, Housing: House,
  Utilities: Zap, Health: HeartPulse, Shopping: ShoppingBag, Entertainment: Film,
  Software: Terminal, Subscription: Repeat, Travel: Plane, Income: Briefcase, Interest: Percent,
  "Bank fees": Landmark, Transfers: ArrowLeftRight, Investments: TrendingUp, Other: Tags,
} satisfies Record<(typeof budgetCategories)[number], typeof Tag>;

export const categoryIcon = (category: string) => {
  const builtin = budgetCategories.find((item) => item === category);
  return builtin ? categoryIcons[builtin] : Tag;
};

const uncategorized = "Uncategorized";

// The list details button applies its own size to descendant SVGs.
const categoryBadgeIcon = (category: string): typeof Tag => (h, props) =>
  categoryIcon(category)(h, { ...props, className: "size-[12px]!" });

const categoryColumn = (rows: readonly { categories: readonly string[] }[]): DataTableColumn => ({
  id: "categories", headerName: "Categories", type: "list", display: "badge",
  typeOptions: {
    options: [...new Set([...rows.flatMap(({ categories }) => categories), uncategorized])].map((value) => ({
      value, icon: categoryBadgeIcon(value), variant: value === uncategorized ? "outline" : "secondary",
    })),
  },
});

const categoryCells = (categories: readonly string[]) =>
  (categories.length ? categories : [uncategorized]).map((label) => ({ value: label, label }));

const dateColumn = {
  id: "date", headerName: "Posted date", type: "date", typeOptions: { timeZone: "UTC", dateStyle: "medium" },
} satisfies DataTableColumn;
const amountColumn = {
  id: "amount", headerName: "Amount (CAD)", type: "number", typeOptions: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
} satisfies DataTableColumn;

export const budgetTable = <Msg>(h: Html.H<Msg>, rows: readonly BudgetTransaction[]) =>
  DataTable(h, {
    props: {
      label: "Transactions",
      status: { empty: "No transactions yet. Import a statement to get started." },
      features: { search: true, filtering: true, sorting: true, pagination: false },
      initialState: { sort: [{ id: "date", direction: "desc" }] },
      columnDefs: [
        dateColumn,
        { id: "description", headerName: "Description", type: "text" },
        {
          id: "account", headerName: "Account", type: "reference",
          typeOptions: { appearance: "resource", imageVariant: "square" },
        },
        typeColumn,
        categoryColumn(rows),
        amountColumn,
      ],
      rowData: rows.map((row) => ({
        id: row.id,
        label: row.description,
        cells: {
          date: `${row.date}T00:00:00Z`,
          description: row.description,
          account: {
            label: row.account,
            imageSrc: row.accountLogoAssetId ? `/api/assets/${row.accountLogoAssetId}/file` : null,
          },
          type: transactionLabels[row.type],
          categories: categoryCells(row.categories),
          amount: row.cents / 100,
        },
      })),
    },
  }) as View.Child<Msg>;

export const statementTable = <Msg>(
  h: Html.H<Msg>,
  rows: typeof BudgetPreview.Type.rows,
  options: {
    excluded: readonly number[];
    busy: boolean;
    selection: (ids: readonly string[]) => Msg;
    edit: (index: number) => Msg;
  },
) => {
  const excluded = new Set(options.excluded);
  return DataTable(h, {
    props: {
      label: "Statement preview",
      classes: { viewport: "min-w-0 max-w-full" },
      features: { search: true, sorting: true, pagination: false },
      selection: { selectedRowIds: rows.flatMap((_, index) => excluded.has(index) ? [] : [String(index)]) },
      columnDefs: [
        dateColumn,
        { id: "description", headerName: "Description", type: "text", truncate: true },
        amountColumn,
        typeColumn,
        categoryColumn(rows),
        { id: "review", headerName: "Review", type: "text", display: "badge" },
      ],
      rowData: rows.map((row, index) => ({
        id: String(index),
        label: `${row.description} (row ${index + 1})`,
        selectable: !options.busy,
         actions: [{ id: "edit", name: "Edit", icon: Pencil, disabled: options.busy }],
        cells: {
          date: `${row.date}T00:00:00Z`,
          description: row.description,
          amount: row.cents / 100,
          type: transactionLabels[row.type],
          categories: categoryCells(row.categories),
          review: row.possibleDuplicate ? "Possible duplicate" : null,
        },
      })),
    },
    onEmit: (event) => {
      if (event._tag === "SelectionChanged") return options.selection(event.selectedRowIds);
      if (event._tag === "RowActionRequested" && event.actionId === "edit") return options.edit(Number(event.rowId));
    },
  }) as View.Child<Msg>;
};
