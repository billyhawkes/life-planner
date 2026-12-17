import { DataTable, type DataTableColumn } from "@krak-stack/registry/data-table/html";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Briefcase, Bus, CircleHelp, Film, HeartPulse,
  House, Landmark, Pencil, Percent, Plane, Repeat, ShoppingBag, ShoppingBasket, Tag, Tags,
  Terminal, TrendingDown, TrendingUp, Undo2, Utensils, Zap,
} from "@krak-stack/registry/lucide-effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";
import { Badge } from "@/components/effectcn/badge";
import { DialogBackdrop, DialogBody, DialogCloseIcon, DialogDescription, DialogPopup, DialogTitle, DialogViewport } from "@/components/effectcn/dialog";
import { budgetCategories, budgetMatches, type BudgetMatch, type BudgetPreview, type BudgetTransaction, TransactionType } from "@/services/budgets/schema";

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

export const transactionTypeIcon = (type: typeof TransactionType.Type) => transactionBadges[type].icon;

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

const categoryLabels = (categories: readonly string[]) =>
  categories.length ? categories : [uncategorized];

const categoryCells = (categories: readonly string[]) =>
  categoryLabels(categories).map((label) => ({ value: label, label }));

type DiffVariant = "destructive" | "success";
const categoryBadges = <Msg>(h: Html.H<Msg>, labels: readonly string[], variant?: DiffVariant) =>
  h.span.class("inline-flex flex-wrap gap-1").children(labels.map((label) =>
    Badge(h, { variant: variant ?? (label === uncategorized ? "outline" : "secondary") })
      .key(label).children(categoryBadgeIcon(label)(h), label),
  ));

const typeBadge = <Msg>(h: Html.H<Msg>, type: typeof TransactionType.Type, change?: DiffVariant) => {
  const { icon, variant } = transactionBadges[type];
  return Badge(h, {
    variant: change ?? (variant === "info" ? "outline" : variant),
    class: !change && variant === "info"
      ? "border-blue-200 bg-blue-100 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/50 dark:text-blue-200"
      : undefined,
  }).children(icon(h), transactionLabels[type]);
};

const dateColumn = {
  id: "date", headerName: "Posted date", type: "date", typeOptions: { timeZone: "UTC", dateStyle: "medium" },
} satisfies DataTableColumn;
const amountColumn = {
  id: "amount", headerName: "Amount (CAD)", type: "number",
  typeOptions: { locale: "en-CA", style: "currency", currency: "CAD" },
} satisfies DataTableColumn;

export const budgetTable = <Msg>(h: Html.H<Msg>, rows: readonly BudgetTransaction[]) =>
  DataTable(h, {
    props: {
      label: "Transactions",
      status: { empty: "No transactions yet. Import a statement to get started." },
      features: {
        search: true, filtering: true, sorting: true, pagination: false,
        grouping: {
          fields: [
            { id: "type", label: "Type" },
            { id: "account", label: "Account" },
            { id: "categories", label: "Category" },
          ],
        },
      },
      initialState: { sort: [{ id: "date", direction: "desc" }] },
      columnDefs: [
        dateColumn,
        { id: "description", headerName: "Description", type: "text" },
        {
          id: "account", headerName: "Account", type: "reference",
          typeOptions: { appearance: "resource", imageVariant: "square" },
        },
        typeColumn,
        {
          ...categoryColumn(rows),
          // A multi-category row can render more than once. The default list menu keys only by row ID.
           cellRenderer: (h, { row }) => categoryBadges(h, row.groups?.categories ?? []),
        },
        amountColumn,
      ],
      rowData: rows.map((row) => ({
        id: row.id,
        label: row.description,
        groups: {
          type: [transactionLabels[row.type]],
          account: [row.account],
          categories: categoryLabels(row.categories),
        },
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

const difference = <Msg>(
  h: Html.H<Msg>,
  changed: boolean,
  saved: (variant?: DiffVariant) => View.Input<Msg>,
  proposed: (variant: DiffVariant) => View.Input<Msg>,
) =>
  changed ? h.div.class("grid gap-1 whitespace-normal wrap-anywhere").children(
    h.span.children(h.span.class("sr-only").children("Saved: "), saved("destructive")),
    h.span.children(h.span.class("sr-only").children("Import: "), proposed("success")),
  ) : saved();

const categoriesChanged = (saved: readonly string[], proposed: readonly string[]) => {
  const before = new Set(saved);
  const after = new Set(proposed);
  return before.size !== after.size || [...before].some((category) => !after.has(category));
};

export const classificationChanged = (
  saved: Pick<typeof BudgetMatch.Type, "type" | "categories">,
  proposed: Pick<typeof BudgetMatch.Type, "type" | "categories">,
) => saved.type !== proposed.type || categoriesChanged(saved.categories, proposed.categories);

const statementRowLabel = (description: string, index: number) => `${description} (row ${index + 1})`;
export const separateTransaction = "new";
export const overrideDuplicates = "override";
export const fillMissingClassification = "fill-missing";

export const duplicateUpdateMatches = (
  matches: readonly (typeof BudgetMatch.Type)[],
  row: Pick<typeof BudgetMatch.Type, "type" | "categories">,
  target: string | null | undefined,
) => {
  if (target === overrideDuplicates) return matches;
  if (target !== fillMissingClassification) return [];
  return matches.filter((match) =>
    (match.type === row.type || match.type === "unclassified") &&
    (match.categories.length === 0 || !categoriesChanged(match.categories, row.categories)) &&
    classificationChanged(match, row));
};

// Split saved matches among repeated statement rows so each saved transaction
// is updated at most once, even when several rows have the same match group.
export const duplicateOverrides = (preview: BudgetPreview) => {
  const groups = new Map<number, number[]>();
  const overrides = new Map<number, (typeof BudgetMatch.Type)[]>();
  preview.rows.forEach(({ matchGroup }, index) => {
    if (matchGroup === null) return;
    const group = groups.get(matchGroup);
    if (group) group.push(index);
    else groups.set(matchGroup, [index]);
  });
  for (const [group, indices] of groups) {
    preview.matchGroups[group]?.forEach((match, offset) => {
      const index = indices[offset % indices.length];
      if (index === undefined) return;
      const matches = overrides.get(index);
      if (matches) matches.push(match);
      else overrides.set(index, [match]);
    });
  }
  return overrides;
};

export const duplicatesDialog = <Msg>(
  h: Html.H<Msg>,
  comparison: { row: BudgetPreview["rows"][number]; matches: readonly (typeof BudgetMatch.Type)[]; index: number; targets: readonly string[] } | undefined,
  options: { open: boolean; close: Msg; exited: Msg },
) => {
    const { open, close, exited } = options;
    const { type = "unclassified", categories = [] } = comparison?.row ?? {};
    const matches = comparison?.matches ?? [];
    const label = comparison ? statementRowLabel(comparison.row.description, comparison.index) : "";
    const targets = new Set(comparison?.targets);
    const byId = new Map(matches.map((match) => [match.id, match]));
    const categoryText = (values: readonly string[]) => values.join(", ") || uncategorized;
    return Dialog(h, {
      key: "duplicate-comparison",
      props: { open: open && comparison !== undefined },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => close,
        Settled: ({ open }) => open ? undefined : exited,
      },
      view: (dialog) => dialog.portal(h.div)?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog, { class: "grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]" }).children(
            DialogPopup(h, dialog, { class: "w-full min-w-0 max-w-5xl max-h-[calc(100dvh-2rem)] overflow-hidden" }).children(
              DialogTitle(h, dialog, { class: "pr-8" }).children("Compare duplicates"),
              DialogCloseIcon(h, dialog),
              DialogDescription(h, dialog).children(
                `${label}. Only the type and categories can change, and only for matches marked Will update.`,
              ),
              DialogBody(h, { class: "min-h-0 min-w-0 overflow-auto" }).children(
                DataTable(h, {
                  props: {
                    label: "Duplicate comparison",
                    classes: { viewport: "min-w-0 max-w-full" },
                    features: { pagination: false },
                    columnDefs: [
                      dateColumn,
                      {
                        id: "description", headerName: "Description", type: "text",
                        cellRenderer: (h, { row }) => h.div.class("grid justify-items-start gap-1 whitespace-normal wrap-anywhere").children(
                          byId.get(row.id)?.description,
                          targets.has(row.id) && Badge(h, { variant: "outline" }).children("Will update"),
                        ),
                      },
                      amountColumn,
                      {
                        id: "type", headerName: "Type", type: "text",
                        cellRenderer: (h, { row }) => {
                          const match = byId.get(row.id);
                           return match && difference(h, match.type !== type,
                             (variant) => typeBadge(h, match.type, variant),
                             (variant) => typeBadge(h, type, variant));
                        },
                      },
                      {
                        id: "categories", headerName: "Categories", type: "text",
                        cellRenderer: (h, { row }) => {
                          const match = byId.get(row.id);
                          if (!match) return undefined;
                           return difference(h, categoriesChanged(match.categories, categories),
                             (variant) => categoryBadges(h, categoryLabels(match.categories), variant),
                             (variant) => categoryBadges(h, categoryLabels(categories), variant));
                        },
                      },
                    ],
                    rowData: matches.map((match, index) => ({
                      id: match.id,
                      label: `Saved match ${index + 1}`,
                      cells: {
                        date: `${match.date}T00:00:00Z`,
                        description: match.description,
                        amount: match.cents / 100,
                        type: transactionLabels[match.type],
                        categories: categoryText(match.categories),
                      },
                    })),
                  },
                }) as View.Child<Msg>,
              ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
    });
};

export const statementTable = <Msg>(
  h: Html.H<Msg>,
  preview: BudgetPreview,
  options: {
    excluded: readonly number[];
    busy: boolean;
    targets: Readonly<Record<string, string>>;
    selection: (ids: readonly string[]) => Msg;
    edit: (index: number) => Msg;
    compare: (index: number) => Msg;
  },
) => {
  const { rows } = preview;
  const overrides = duplicateOverrides(preview);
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
        {
          id: "outcome", headerName: "Result", type: "list", actionsLabel: "Result",
          directItemAction: true, itemActions: [{ id: "details", name: "View transaction details", disabled: options.busy }],
        },
      ],
      rowData: rows.map((row, index) => {
        const target = options.targets[index];
        const matches = budgetMatches(preview, row);
        const updates = duplicateUpdateMatches(overrides.get(index) ?? [], row, target).length;
        const outcome = [
          {
            value: matches.length ? "duplicates" : "transaction",
            label: excluded.has(index) ? (matches.length && target === undefined ? "Skip duplicate" : "Skip")
              : !matches.length ? "Add transaction"
              : target === separateTransaction ? "Add separate transaction"
              : updates > 0 ? `Update ${updates === 1 ? "duplicate" : `${updates} duplicates`}`
              : "Skip duplicate",
          },
          ...(row.type === "unclassified" ? [{ value: "missing-type", label: "Missing type" }] : []),
          ...(row.categories.length === 0 ? [{ value: "missing-categories", label: "Missing categories" }] : []),
        ];
        return {
          id: String(index),
          label: statementRowLabel(row.description, index),
          selectable: !options.busy && (!matches.length || target !== undefined),
          actions: [{ id: "edit", name: "Edit", icon: Pencil, disabled: options.busy }],
          cells: {
            date: `${row.date}T00:00:00Z`,
            description: row.description,
            amount: row.cents / 100,
            type: transactionLabels[row.type],
            categories: categoryCells(row.categories),
            outcome,
          },
        };
      }),
    },
    onEmit: (event) => {
      if (event._tag === "SelectionChanged") return options.selection(event.selectedRowIds);
      if (event._tag === "RowActionRequested" && event.actionId === "edit") return options.edit(Number(event.rowId));
      if (event._tag === "ItemActionRequested" && event.columnId === "outcome" && event.actionId === "details") {
        return event.itemId === "duplicates" ? options.compare(Number(event.rowId)) : options.edit(Number(event.rowId));
      }
    },
  }) as View.Child<Msg>;
};
