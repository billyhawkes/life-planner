import { ArrowLeft, FolderOpen, Landmark } from "@krak-stack/registry/lucide-effect";
import { SidebarPageHeader } from "@krak-stack/registry/sidebar-layout/html";
import { AssetInput } from "@krak-stack/registry/assets/asset-input/html";
import { AssetList } from "@krak-stack/registry/assets/queries";
import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Checkbox, Dialog, Select } from "effect/ui/kit";
import { Button, buttonVariants } from "@/components/effectcn/button";
import { CheckboxIndicator, CheckboxLabel, CheckboxRoot } from "@/components/effectcn/checkbox";
import {
  DialogBackdrop, DialogBody, DialogCloseIcon, DialogDescription, DialogFooter,
  DialogPopup, DialogTitle, DialogViewport,
} from "@/components/effectcn/dialog";
import { Input } from "@/components/effectcn/input";
import { Textarea } from "@/components/effectcn/textarea";
import {
  SelectIcon, SelectItem, SelectItemIndicator, SelectItemText, SelectLabel,
  SelectPopup, SelectPositioner, SelectTrigger, SelectValue,
} from "@/components/effectcn/select";
import { PlannerRoute } from "@/router";
import { BudgetAccounts, CreateBudgetAccount, ImportBudget, PreviewBudget, RetryBudgetAccounts, UpdateBudgetAccount } from "@/services/budgets/client";
import { BudgetAccount, budgetCategories, budgetMatches, BudgetAssetId, BudgetAssetRequest, BudgetImportError, BudgetImportResult, BudgetPreview, BudgetStatementMime, BudgetTransactionId, NewBudgetAccount, TransactionType, typesForAmount } from "@/services/budgets/schema";
import { BudgetImportSearch } from "./route";
import { AccountsTable } from "./accounts-table";
import { categoryIcon, dollars, duplicateOverrides, duplicatesDialog, duplicateUpdateMatches, fillMissingClassification, overrideDuplicates, separateTransaction, statementTable, transactionLabels, transactionTypeIcon } from "./table";
import { BudgetsView } from "./view";

const EditorSelect = Schema.Literals(["account", "type", "match"]);
const AccountField = Schema.Literals(["name", "notes", "url"]);
const AccountDraft = Schema.Struct({
  id: Schema.NullOr(Schema.String), name: Schema.String, notes: Schema.String, url: Schema.String,
  logoAssetId: Schema.NullOr(BudgetAssetId),
});
export const BudgetCreateKind = Schema.Literals(["statement", "account"]);
export const BudgetCreateRequest = Schema.Struct({ kind: BudgetCreateKind, sequence: Schema.Number });
const skipDuplicate = "skip";
const DuplicateTarget = Schema.Literals([fillMissingClassification, overrideDuplicates, separateTransaction]);
const EditDraft = Schema.Struct({
  index: Schema.Int, type: TransactionType, categories: Schema.Array(Schema.String),
  target: Schema.NullOr(DuplicateTarget),
});

const Message = UiSchema.TaggedEnum({
  OpenStatement: {},
  OpenAccount: {},
  EditAccount: { account: BudgetAccount },
  LeftReview: {},
  RestoreSelection: {},
  CloseStatement: {},
  StatementExited: {},
  Account: { id: Schema.String },
  RetryAccounts: {},
  AccountDetails: { id: Schema.String },
  CloseAccountDetails: {},
  AccountDetailsExited: {},
  AccountField: { field: AccountField, value: Schema.String },
  AccountLogo: { assetId: Schema.NullOr(BudgetAssetId) },
  SaveAccount: {},
  AccountSaved: { accountId: Schema.String },
  Choose: { assetId: Schema.String },
  Preview: {},
  Previewed: { preview: BudgetPreview, restored: Schema.optionalKey(Schema.Literal(true)) },
  RestoreFailed: { request: BudgetAssetRequest, error: Schema.String },
  Failed: { error: Schema.String },
  Selection: { ids: Schema.Array(Schema.String) },
  EditRow: { index: Schema.Int },
  CompareDuplicates: { index: Schema.Int },
  CloseComparison: {},
  ComparisonExited: {},
  CloseEditor: {},
  EditorExited: {},
  ApplyEdit: {},
  OpenSelect: { field: Schema.NullOr(EditorSelect) },
  Classify: { type: TransactionType },
  PickMatch: { target: Schema.NullOr(DuplicateTarget) },
  ToggleCategory: { category: Schema.String, checked: Schema.Boolean },
  Save: {},
  Saved: { result: BudgetImportResult },
});

const Events = UiSchema.TaggedEnum({ Imported: { notice: Schema.String } });

const budgetError = (error: unknown, fallback: string) =>
  error instanceof BudgetImportError ? error.message : fallback;
const previewError = (error: unknown) =>
  budgetError(error, "Could not read the statement. Check the file and try again.");

const restorePreview = (request: typeof BudgetAssetRequest.Type) =>
  PreviewBudget.make({ payload: request }).pipe(Command.match({
    onSuccess: (preview) => Message.Previewed({ preview, restored: true }),
    onFailure: (error) => Message.RestoreFailed({ request, error: previewError(error) }),
  }));

const initial = {
  statementOpen: false, accountId: "", assetId: "", preview: null, busy: false, error: "", notice: "",
  accountDraft: null, accountOnly: false, accountDetailsId: null,
  excluded: [], targets: {}, editing: null, openSelect: null, comparison: null,
  statementClosing: false, accountDetailsClosing: false, editorClosing: false, comparisonClosing: false,
  restoring: false,
};

export const BudgetImportView = Html.component({
  name: "BudgetImportView",
  restore: false,
  props: Schema.Struct({
    search: Schema.NullOr(BudgetImportSearch),
    currentMonth: Schema.String,
    review: Schema.Boolean,
    create: Schema.NullOr(BudgetCreateRequest),
  }),
  model: Schema.Struct({
    statementOpen: Schema.Boolean, accountId: Schema.String, assetId: Schema.String, preview: Schema.NullOr(BudgetPreview),
    accountDraft: Schema.NullOr(AccountDraft),
    accountOnly: Schema.Boolean,
    accountDetailsId: Schema.NullOr(Schema.String),
    statementClosing: Schema.Boolean,
    accountDetailsClosing: Schema.Boolean,
    editorClosing: Schema.Boolean,
    comparisonClosing: Schema.Boolean,
    busy: Schema.Boolean, error: Schema.String, notice: Schema.String,
    restoring: Schema.Boolean,
    editing: Schema.NullOr(EditDraft), openSelect: Schema.NullOr(EditorSelect),
    excluded: Schema.Array(Schema.Number),
    comparison: Schema.NullOr(Schema.Struct({
       index: Schema.Int, targets: Schema.Array(BudgetTransactionId),
    })),
    targets: Schema.Record(Schema.String, DuplicateTarget),
  }),
  message: Message,
  events: Events,
  queries: {
    accounts: {
      query: BudgetAccounts, restore: false,
      args: ({ model, props }) => model.statementOpen || model.statementClosing ||
        model.accountDetailsId !== null || model.preview !== null || props.search?.tab === "accounts" ? {} : undefined,
    },
    library: {
      query: AssetList, restore: false,
      args: ({ model }) => model.statementOpen || model.statementClosing
        ? { scopeKey: "planner-owner:intake", showFiles: model.accountDraft !== null }
        : undefined,
    },
  },
}).make({
  init: ($) => {
    const { review, search } = $.props;
    const selection = { accountId: search?.accountId ?? "", assetId: search?.assetId ?? "" };
    const request = Schema.decodeUnknownOption(BudgetAssetRequest)(selection);
    const model = { ...initial, ...selection };
    return review && request._tag === "Some"
      ? $.set({ ...model, busy: true, restoring: true }).run(restorePreview(request.value))
      : { ...model, statementOpen: review };
  },
  onPropsChange: (props, previous) => {
    if (props.create && props.create.sequence !== previous.create?.sequence)
      return props.create.kind === "account" ? Message.OpenAccount() : Message.OpenStatement();
    if (previous.review && !props.review) return Message.LeftReview();
    if (props.review && (!previous.review || props.search?.accountId !== previous.search?.accountId ||
      props.search?.assetId !== previous.search?.assetId)) return Message.RestoreSelection();
  },
  update: {
    OpenStatement: ($) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, statementClosing: false, accountId: $.props.search?.accountId ?? $.model.accountId,
      assetId: $.props.search?.assetId ?? "",
      error: "", notice: "", accountDraft: null, openSelect: null, accountOnly: false,
    }),
    OpenAccount: ($) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, statementClosing: false, accountOnly: true,
      accountDraft: { id: null, name: "", notes: "", url: "", logoAssetId: null }, error: "", notice: "",
    }),
    EditAccount: ($, { account }) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, statementClosing: false, accountOnly: true,
      accountDraft: {
        id: account.id, name: account.name, notes: account.notes ?? "", url: account.url ?? "",
        logoAssetId: account.logoAssetId,
      },
      error: "",
    }),
    LeftReview: ($) => $.evolve({
      preview: null, assetId: "", editing: null, editorClosing: false, excluded: [], targets: {}, notice: "",
      busy: $.model.restoring ? false : $.model.busy, restoring: false, error: "",
      comparison: null, comparisonClosing: false,
    }),
    RestoreSelection: ($) => {
      const { accountId = "", assetId = "" } = $.props.search ?? {};
      const { preview } = $.model;
      if (preview?.accountId === accountId && preview.assetId === assetId) return $.model;
      const request = Schema.decodeUnknownOption(BudgetAssetRequest)({ accountId, assetId });
      const restoring = request._tag === "Some";
      const next = $.evolve({
        accountId, assetId, statementOpen: !restoring, statementClosing: false, preview: null, editing: null,
        busy: restoring, restoring, accountOnly: false, accountDraft: null,
        editorClosing: false, excluded: [], targets: {}, notice: "", error: "", openSelect: null,
        comparison: null, comparisonClosing: false,
      });
      return request._tag === "Some" ? next.run(restorePreview(request.value)) : next;
    },
    // Keep the content and its queries alive until the dialog's exit settles.
    CloseStatement: ($) => $.model.busy || !$.model.statementOpen ? $.model : $.evolve({
      statementOpen: false, statementClosing: true, openSelect: null,
    }),
    StatementExited: ($) => $.model.statementClosing
      ? $.evolve({ statementClosing: false, accountOnly: false, error: "", accountDraft: null })
      : $.model,
    Account: ($, { id }) => $.evolve({ accountId: id, error: "", openSelect: null }),
    RetryAccounts: ($) => $.run(RetryBudgetAccounts.make({})),
    AccountDetails: ($, { id }) => $.evolve({ accountDetailsId: id, accountDetailsClosing: false }),
    CloseAccountDetails: ($) => $.model.accountDetailsId === null ? $.model : $.evolve({ accountDetailsClosing: true }),
    AccountDetailsExited: ($) => $.model.accountDetailsClosing || $.props.review || $.props.search?.tab !== "accounts"
      ? $.evolve({ accountDetailsId: null, accountDetailsClosing: false })
      : $.model,
    AccountField: ($, { field, value }) => $.model.accountDraft
      ? $.evolve({ accountDraft: { ...$.model.accountDraft, [field]: value }, error: "" }) : $.model,
    AccountLogo: ($, { assetId }) => $.model.accountDraft && !$.model.busy
      ? $.evolve({ accountDraft: { ...$.model.accountDraft, logoAssetId: assetId }, error: "" }) : $.model,
    SaveAccount: ($) => {
      const draft = $.model.accountDraft;
      if (!draft || $.model.busy || !$.model.statementOpen) return $.model;
      const account = Schema.decodeUnknownOption(NewBudgetAccount)({
        name: draft.name.trim(), notes: draft.notes.trim() || null, url: draft.url.trim() || null,
        logoAssetId: draft.logoAssetId,
      });
      if (account._tag === "None")
        return $.evolve({ error: "Enter a valid account name and, if provided, an HTTP or HTTPS URL." });
      const onSuccess = (account: typeof BudgetAccount.Type) => Message.AccountSaved({ accountId: account.id });
      const next = $.evolve({ busy: true, error: "" });
      return draft.id
        ? next.run(UpdateBudgetAccount.make({ accountId: draft.id, details: account.value }).pipe(Command.match({
          onSuccess,
          onFailure: (error) => Message.Failed({
            error: error._tag === "NotFound" ? "This account no longer exists."
              : budgetError(error, "Could not save the account. Try again."),
          }),
        })))
        : next.run(CreateBudgetAccount.make({ payload: account.value }).pipe(Command.match({
          onSuccess,
          onFailure: (error) => Message.Failed({
            error: budgetError(error, "Could not save the account. Try again."),
          }),
        })));
    },
    AccountSaved: ($, { accountId }) => {
      const edited = $.model.accountDraft?.id != null;
      const showAccounts = !edited && $.props.search !== null && !$.props.review;
      const next = $.evolve({
        accountId: edited ? $.model.accountId : accountId, busy: false,
        statementOpen: false, statementClosing: true,
        notice: !edited && !showAccounts ? "Account added." : "",
      });
      return !showAccounts ? next : next.run(Router.patchSearch(
        PlannerRoute, PlannerRoute.budgets({ search: $.props.search ?? {} }), { tab: "accounts" }, { history: "push" },
      ).pipe(Command.asNoop));
    },
    Choose: ($, { assetId }) => $.evolve({ assetId, error: "" }),
    Preview: ($) => {
      if ($.model.busy || !$.model.statementOpen || $.model.accountDraft) return $.model;
      const request = Schema.decodeUnknownOption(BudgetAssetRequest)({ accountId: $.model.accountId, assetId: $.model.assetId });
      if (request._tag === "None") return $.evolve({ error: "Choose an account and a statement." });
      return $.evolve({ busy: true, error: "" }).run(
        PreviewBudget.make({ payload: request.value }).pipe(Command.match({
          onSuccess: (preview) => Message.Previewed({ preview }),
          onFailure: (error) => Message.Failed({ error: previewError(error) }),
        })),
      );
    },
      Previewed: ($, { preview, restored }) => {
       if (restored && (!$.model.restoring || !$.props.review || $.model.accountId !== preview.accountId ||
         $.model.assetId !== preview.assetId)) return $.model;
       const targets: Record<string, typeof DuplicateTarget.Type> = Object.fromEntries(
         [...duplicateOverrides(preview)].flatMap(([index, matches]) => {
           const row = preview.rows[index];
           return row && duplicateUpdateMatches(matches, row, fillMissingClassification).length
             ? [[index, fillMissingClassification] as const] : [];
         }),
       );
       const excluded = preview.rows.flatMap((row, index) =>
         budgetMatches(preview, row).length && targets[index] === undefined ? [index] : []);
       const next = $.evolve({
         preview, statementOpen: false, statementClosing: $.model.statementOpen, busy: false, restoring: false, notice: "",
        editing: null, editorClosing: false, openSelect: null,
         excluded, targets,
        comparison: null, comparisonClosing: false,
       });
       if (restored) return next;
      const selection = { accountId: preview.accountId, assetId: preview.assetId };
      const route = PlannerRoute.budgetImport({ search: $.props.search ?? {} });
      return next.run(($.props.review
        ? Router.patchSearch(PlannerRoute, route, selection)
        : Router.push(PlannerRoute, PlannerRoute.budgetImport({ search: { ...route.search, ...selection } }))
      ).pipe(Command.asNoop));
    },
    RestoreFailed: ($, { request, error }) => $.model.restoring && $.props.review &&
      $.model.accountId === request.accountId && $.model.assetId === request.assetId
      ? $.evolve({ busy: false, restoring: false, error }) : $.model,
    Failed: ($, { error }) => $.evolve({ busy: false, error }),
    Selection: ($, { ids }) => {
      const preview = $.model.preview;
      if (!preview || $.model.busy) return $.model;
      const selected = new Set(ids);
      return $.evolve({ excluded: preview.rows.flatMap((row, index) =>
        selected.has(String(index)) && (!budgetMatches(preview, row).length || $.model.targets[index] !== undefined) ? [] : [index],
      ) });
    },
    EditRow: ($, { index }) => {
      const { preview, busy, targets } = $.model;
      const row = preview?.rows[index];
      if (!preview || !row || busy) return $.model;
      return $.evolve({
        editing: { index, type: row.type, categories: row.categories, target: targets[index] ?? null },
        editorClosing: false, openSelect: null,
      });
    },
    CompareDuplicates: ($, { index }) => {
      const { preview, busy, excluded, targets } = $.model;
      const row = preview?.rows[index];
      if (busy || !preview || !row || !budgetMatches(preview, row).length) return $.model;
      const target = targets[index];
      return $.evolve({
        comparison: {
          index,
          targets: excluded.includes(index) ? []
            : duplicateUpdateMatches(duplicateOverrides(preview).get(index) ?? [], row, target).map(({ id }) => id),
        },
        comparisonClosing: false,
      });
    },
    CloseComparison: ($) => $.model.comparison === null ? $.model : $.evolve({ comparisonClosing: true }),
    ComparisonExited: ($) => $.model.comparisonClosing
      ? $.evolve({ comparison: null, comparisonClosing: false }) : $.model,
    CloseEditor: ($) => $.model.editing === null ? $.model : $.evolve({ editorClosing: true, openSelect: null }),
    EditorExited: ($) => $.model.editorClosing ? $.evolve({ editing: null, editorClosing: false }) : $.model,
    OpenSelect: ($, { field }) => $.evolve({ openSelect: field }),
    Classify: ($, { type }) => $.model.editing
      ? $.evolve({ openSelect: null, editing: { ...$.model.editing, type } }) : $.model,
    PickMatch: ($, { target }) => $.model.editing
      ? $.evolve({ openSelect: null, editing: { ...$.model.editing, target } }) : $.model,
    ToggleCategory: ($, { category, checked }) => {
      const { editing } = $.model;
      if (!editing) return $.model;
      return $.evolve({ editing: {
        ...editing,
        categories: checked ? [...new Set([...editing.categories, category])]
          : editing.categories.filter((value) => value !== category),
      } });
    },
    ApplyEdit: ($) => {
      const { editing, preview } = $.model;
      if (!editing || $.model.editorClosing || !preview) return $.model;
      const { index, type, categories } = editing;
      const row = preview.rows[index];
      if (!row || !typesForAmount(row.cents).includes(type)) return $.model;
      const edited = { ...row, type, categories };
      const target = editing.target === fillMissingClassification &&
          !duplicateUpdateMatches(duplicateOverrides(preview).get(index) ?? [], edited, editing.target).length
        ? null : editing.target;
      const { [index]: _previousTarget, ...otherTargets } = $.model.targets;
      return $.evolve({
        editorClosing: true, openSelect: null,
        targets: target === null ? otherTargets : { ...otherTargets, [index]: target },
        excluded: target !== null ? $.model.excluded.filter((value) => value !== index)
          : budgetMatches(preview, row).length ? [...new Set([...$.model.excluded, index])] : $.model.excluded,
        preview: {
          ...preview,
          rows: preview.rows.map((row, i) => i === index ? edited : row),
        },
      });
    },
    Save: ($) => {
      const { preview, busy, excluded } = $.model;
      if (!preview || busy || ($.model.editing && !$.model.editorClosing) || $.model.statementOpen) return $.model;
      const overrides = duplicateOverrides(preview);
      const rows = preview.rows.flatMap((row, index) => {
        if (excluded.includes(index)) return [];
        const { date, description, cents, type, categories } = row;
        const matches = budgetMatches(preview, row);
        const target = $.model.targets[index];
        const [first, ...rest] = duplicateUpdateMatches(overrides.get(index) ?? [], row, target);
        if (matches.length && !first && target !== separateTransaction) return [];
        const expected = ({ id, type, categories }: (typeof matches)[number]) => ({ id, type, categories });
        return [{
          date, description, cents, type, categories, sourceIndex: index,
          ...(first ? { updateMatches: [expected(first), ...rest.map(expected)] as const }
            : target === separateTransaction ? { allowDuplicate: true as const } : {}),
        }];
      });
      if (!rows.length) return $.model;
      return $.evolve({ busy: true, error: "", openSelect: null }).run(
        ImportBudget.make({ payload: {
          accountId: preview.accountId, assetId: preview.assetId, hash: preview.hash, confirmationId: preview.confirmationId, rows,
        } }).pipe(Command.match({
          onSuccess: (result) => Message.Saved({ result }),
          onFailure: (error) => Message.Failed({ error: budgetError(error, "Could not save the import. Try again.") }),
        })),
      );
    },
    Saved: ($, { result }) => $.set({
      ...initial, accountId: $.model.accountId,
    }).emit(Events.Imported({
      notice: [
        result.imported > 0 && `Imported ${result.imported} ${result.imported === 1 ? "transaction" : "transactions"}.`,
        result.updated > 0 && `Updated ${result.updated} ${result.updated === 1 ? "transaction" : "transactions"}.`,
        result.skipped > 0 && `Skipped ${result.skipped} possible ${result.skipped === 1 ? "duplicate" : "duplicates"}.`,
      ].filter(Boolean).join(" "),
    })),
  },
  view: (h, model) => {
    const { accountId: _accountId, assetId: _assetId, ...budgetSearch } = h.props.search ?? {};
    const accountsResult = h.queries.accounts;
    const accounts = accountsResult._tag === "Success" ? accountsResult.value : [];
    const accountsLoadFailed = accountsResult._tag === "Failure";
    const retryAccounts = () => Button(h, {
      variant: "outline", size: "sm", onPress: Message.RetryAccounts(),
    }).children("Retry accounts");
    const selectedAccount = accounts.find(({ id }) => id === model.accountId);
    const accountDetails = accounts.find(({ id }) => id === model.accountDetailsId);
    const library = h.queries.library;
    const statements = library._tag === "Success"
      ? library.value.items.filter(({ mimeType }) => Schema.is(BudgetStatementMime)(mimeType)) : [];
    const logos = library._tag === "Success" ? library.value.items.filter(({ mimeType }) => mimeType.startsWith("image/")) : [];
    const preview = model.preview;
    const comparison = model.comparison;
    const comparisonRow = comparison === null ? undefined : preview?.rows[comparison.index];
    const draft = model.editing;
    const editing = draft === null ? undefined : preview?.rows[draft.index];
    const editingMatches = preview && editing ? budgetMatches(preview, editing) : [];
    const canFillMissing = preview && draft && editing && editingMatches.length > 0 &&
      duplicateUpdateMatches(
        duplicateOverrides(preview).get(draft.index) ?? [],
        editing,
        fillMissingClassification,
      ).length > 0;
    const categoryItems = [...new Set([...budgetCategories, ...(draft?.categories ?? []), ...(editing?.categories ?? [])])];
    type SelectChoice = { value: string; label: string; icon?: ReturnType<typeof transactionTypeIcon>; logoAssetId?: string | null };
    const choiceVisual = (choice: SelectChoice | undefined) => {
      if (choice?.logoAssetId) return h.img.class("size-[15px] shrink-0 rounded-xs object-contain")
        .attrs({ src: `/api/assets/${choice.logoAssetId}/file`, alt: "" });
      return choice?.icon?.(h, { size: 15 });
    };
    const editSelect = (
      field: typeof EditorSelect.Type,
      label: string,
      value: string | null,
      items: readonly SelectChoice[],
      picked: (value: string) => typeof Message.Type | undefined,
    ) => {
      const selectedChoice = items.find((item) => item.value === value);
      return Select(h, {
        key: field,
        props: {
          value, items: items.map(({ value, label }) => ({ value, label })),
          open: model.openSelect === field, disabled: model.busy || items.length === 0,
          placeholder: field === "account" ? "Choose an account" : undefined,
          alignItemWithTrigger: false,
        },
        onEmit: {
          RequestedOpen: () => Message.OpenSelect({ field }),
          RequestedClose: () => Message.OpenSelect({ field: null }),
          Picked: ({ value }) => typeof value === "string" ? picked(value) : undefined,
          Settled: () => undefined,
        },
        view: (select) => h.div.class("min-w-0").children(
          SelectLabel(h, select).children(label),
          SelectTrigger(h, select, { class: "w-full min-w-0" }).children(
            choiceVisual(selectedChoice),
            SelectValue(h, select, { class: "flex-1" }), SelectIcon(h, select),
          ),
          SelectPositioner(h, select)?.children(
            SelectPopup(h, select).children(items.map((item) =>
              SelectItem(h, select, { value: item.value }).children(
                choiceVisual(item),
                SelectItemText(h, select).children(item.label),
                SelectItemIndicator(h, select, { value: item.value }),
              ),
            )),
          ),
        ),
      });
    };
    return h.div.class(h.props.search || model.notice ? "grid min-w-0 gap-4" : "contents").children(
      !h.props.review && h.props.search && BudgetsView(h, {
        props: { search: h.props.search, currentMonth: h.props.currentMonth },
        slots: {
           accounts: h.div.class("grid min-w-0 gap-2").children(
             accountsLoadFailed && h.div.children(retryAccounts()),
             AccountsTable(h, {
               props: {
                 rows: accounts,
                 loading: accountsResult._tag === "Initial",
                 ...(accountsLoadFailed ? { error: "Could not load budget accounts." } : {}),
               },
               onEmit: (event) => event._tag === "Edit" ? Message.EditAccount({ account: event.account })
                 : Message.AccountDetails({ id: event.id }),
             }),
           ),
        },
      }),
       model.notice && h.p.attr("role", "status").children(model.notice),
       h.props.review && [
      SidebarPageHeader(h, {
        props: {
          title: "Import statement",
          description: "Review and confirm transactions before adding them to Budgets.",
        },
      }),
      h.div.class("flex flex-wrap items-center gap-2").children(
        h.a.class(buttonVariants({ variant: "outline", size: "sm" }))
           .attr("href", PlannerRoute.budgets.href({ search: budgetSearch }))
          .children(ArrowLeft(h), "Back to Budgets"),
        Button(h, {
          variant: "outline", size: "sm", props: { disabled: model.busy },
          onPress: Message.OpenStatement(),
        }).attr("aria-haspopup", "dialog").children(FolderOpen(h), preview || model.notice ? "Choose another statement" : "Choose statement"),
      ),
       !model.statementOpen && !model.statementClosing && model.error && h.p.attr("role", "alert").children(model.error),
      !model.statementOpen && model.busy && h.p.attr("role", "status").children(model.restoring ? "Reading statement…" : "Saving transactions…"),
          preview && h.div.class("grid min-w-0 gap-3").children(
               h.p.class("text-sm").children(`Review ${preview.rows.length} extracted rows for ${accounts.find(({ id }) => id === preview.accountId)?.name ?? preview.account}. By default, duplicates are skipped unless the import fills in a missing type or category without changing what's already set. To change how a duplicate is handled, use Actions → Edit → Save to.`),
             statementTable(h, preview, {
              excluded: model.excluded, busy: model.busy,
              targets: model.targets,
              selection: (ids) => Message.Selection({ ids }),
              edit: (index) => Message.EditRow({ index }),
              compare: (index) => Message.CompareDuplicates({ index }),
            }),
           h.div.class("flex justify-end").children(
             Button(h, { props: { disabled: model.busy || model.excluded.length === preview.rows.length }, onPress: Message.Save() })
               .children("Confirm import"),
          ),
         ),
       ],
        duplicatesDialog(h, preview && comparison && comparisonRow ? {
          row: comparisonRow, index: comparison.index, matches: budgetMatches(preview, comparisonRow),
          targets: comparison.targets,
        } : undefined, {
          open: h.props.review && !model.comparisonClosing,
          close: Message.CloseComparison(),
          exited: Message.ComparisonExited(),
        }),
       Dialog(h, {
        key: "statement-picker",
        props: { open: model.statementOpen, disablePointerDismissal: model.busy },
         onEmit: {
           RequestedOpen: () => undefined,
           RequestedClose: () => Message.CloseStatement(),
           Settled: ({ open }) => open ? undefined : Message.StatementExited(),
         },
        view: (dialog) => dialog.portal(h.div)?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog, { class: "grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]" }).children(
            DialogPopup(h, dialog, { class: "min-w-0 max-h-[calc(100dvh-2rem)] overflow-hidden" }).children(
              DialogTitle(h, dialog, { class: "pr-8" }).children(model.accountOnly
                ? model.accountDraft?.id ? "Edit account" : "Add account"
                : "Choose statement"),
              DialogCloseIcon(h, dialog).attr("disabled", model.busy ? "" : undefined),
              DialogDescription(h, dialog).children(model.accountOnly
                ? model.accountDraft?.id ? "Update the account name, notes, URL, or logo." : "Create an account to link to future statement imports."
                : "Upload a PDF or CSV to Assets or choose an existing file."),
              DialogBody(h, { class: "min-h-0 min-w-0 overflow-y-auto pr-1" }).children(
                model.accountDraft ? h.form.class("grid gap-3")
                  .on("submit", Message.SaveAccount()).children(
                    h.label.class("grid gap-1 text-sm").children("Name", Input(h, {
                      props: { value: model.accountDraft.name, disabled: model.busy },
                      onUpdate: ({ value }) => Message.AccountField({ field: "name", value }),
                    }).attrs({ required: "", maxlength: "100", placeholder: "e.g. EQ Bank Savings" })),
                    h.label.class("grid gap-1 text-sm").children("Notes", Textarea(h)
                      .attrs({ maxlength: "4000", disabled: model.busy ? "" : undefined })
                      .value(model.accountDraft.notes)
                      .on("input", ({ value }) => Message.AccountField({ field: "notes", value }))),
                    h.label.class("grid gap-1 text-sm").children("URL", Input(h, {
                      props: { value: model.accountDraft.url, disabled: model.busy },
                      onUpdate: ({ value }) => Message.AccountField({ field: "url", value }),
                    }).attrs({ type: "url", maxlength: "2048", placeholder: "https://…" })),
                    AssetInput(h, {
                      key: "account-logo",
                      props: {
                        label: "Account logo",
                        kind: "image",
                        messages: { en: { placeholder: "Choose logo" } },
                        assets: logos,
                        value: model.accountDraft.logoAssetId ?? undefined,
                        uploadMode: "dialog",
                        disabled: model.busy,
                        access: { scopeKey: "planner-owner:intake", permissions: ["create"] },
                      },
                      onEmit: (event) => {
                        const assetId = event._tag === "Published" ? event.assetId : event.ids[0] ?? null;
                        if (assetId === null || Schema.is(BudgetAssetId)(assetId)) return Message.AccountLogo({ assetId });
                      },
                    }),
                    DialogFooter(h).children(
                      Button(h, { variant: "outline", props: { disabled: model.busy }, onPress: Message.CloseStatement() }).children("Cancel"),
                      Button(h, { props: { type: "submit", disabled: model.busy } }).children("Save account"),
                    ),
                  ) : h.div.class("grid gap-2").children(
                    editSelect("account", "Account", selectedAccount?.id ?? null,
                       accounts.map(({ id, name, logoAssetId }) => ({ value: id, label: name, logoAssetId, icon: Landmark })),
                      (id) => accounts.some((account) => account.id === id) ? Message.Account({ id }) : undefined),
                    accountsLoadFailed && h.div.class("flex flex-wrap items-center gap-2").children(
                      h.p.attr("role", "alert").children("Could not load budget accounts."),
                      retryAccounts(),
                    ),
                    accountsResult._tag === "Success" && !accounts.length &&
                       h.p.class("text-muted-foreground").children("Create an account from Create → Budgets → Account before importing a statement."),
                    selectedAccount?.notes && h.p.class("whitespace-pre-wrap wrap-anywhere text-muted-foreground").children(selectedAccount.notes),
                    selectedAccount?.url && h.a.class("w-fit underline")
                      .attrs({ href: selectedAccount.url, target: "_blank", rel: "noopener noreferrer" })
                      .children("Open account URL"),
                  ),
                 !model.accountOnly && AssetInput(h, {
                  key: "statement-upload",
                  props: {
                    label: "Statement file",
                     accept: ".pdf,.csv,application/pdf,text/csv",
                    assets: statements,
                    value: model.assetId || undefined,
                     uploadMode: "dialog",
                    disabled: model.busy,
                    access: { scopeKey: "planner-owner:intake", permissions: ["create"] },
                  },
                  onEmit: (event) => {
                    if (event._tag === "Published") return Message.Choose({ assetId: event.assetId });
                    if (event._tag === "Changed") return Message.Choose({ assetId: event.ids[0] ?? "" });
                  },
                }),
                 !model.accountOnly && h.p.class("text-xs text-muted-foreground").children("CSV columns: date (YYYY-MM-DD), description, amount (signed CAD). Type and categories are optional."),
                 library._tag === "Failure" && h.p.attr("role", "alert").children("Could not load Assets. Check that document intake is enabled."),
                model.error && h.p.attr("role", "alert").children(model.error),
                model.busy && h.p.attr("role", "status").children(model.accountDraft ? "Saving account…" : "Reading statement…"),
              ),
              DialogFooter(h).children(
                !model.accountDraft && Button(h, {
                  props: { disabled: model.busy || !selectedAccount || !model.assetId }, onPress: Message.Preview(),
                }).children("Preview statement"),
              ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
      }),
      Dialog(h, {
        key: "account-details",
         props: { open: !h.props.review && h.props.search?.tab === "accounts" && !!accountDetails && !model.accountDetailsClosing },
         onEmit: {
           RequestedOpen: () => undefined,
           RequestedClose: () => Message.CloseAccountDetails(),
           Settled: ({ open }) => open ? undefined : Message.AccountDetailsExited(),
         },
        view: (dialog) => dialog.portal(h.div)?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog).children(
            DialogPopup(h, dialog).children(
              DialogTitle(h, dialog, { class: "pr-8 wrap-anywhere" }).children(accountDetails?.name ?? "Account details"),
              DialogCloseIcon(h, dialog),
              DialogBody(h, { class: "min-h-0 overflow-y-auto" }).children(
                accountDetails?.notes && h.p.class("whitespace-pre-wrap wrap-anywhere").children(accountDetails.notes),
                accountDetails?.url && h.a.class("w-fit underline")
                  .attrs({ href: accountDetails.url, target: "_blank", rel: "noopener noreferrer" })
                  .children("Open account URL"),
                !accountDetails?.notes && !accountDetails?.url && h.p.children("No notes or URL saved."),
              ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
      }),
      Dialog(h, {
        key: "transaction-editor",
         props: { open: h.props.review && !!(draft && editing) && !model.editorClosing },
         onEmit: {
           RequestedOpen: () => undefined,
           RequestedClose: () => Message.CloseEditor(),
           Settled: ({ open }) => open ? undefined : Message.EditorExited(),
         },
        view: (dialog) => dialog.portal(h.div)?.children(
          DialogBackdrop(h, dialog),
          DialogViewport(h, dialog, { class: "grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]" }).children(
            DialogPopup(h, dialog, { class: "min-w-0 max-h-[calc(100dvh-2rem)] overflow-hidden" }).children(
              DialogTitle(h, dialog, { class: "pr-8" }).children("Edit transaction"),
              DialogCloseIcon(h, dialog),
              editing && draft && h.form.class("flex min-h-0 flex-col gap-4")
                .on("submit", Message.ApplyEdit()).children(
                  DialogDescription(h, dialog).class("wrap-anywhere").children(`${editing.description} · ${dollars(editing.cents)}`),
                   DialogBody(h, { class: "min-h-0 min-w-0 overflow-y-auto" }).children(
                      editingMatches.length > 0 && editSelect("match", "Save to", draft.target ?? skipDuplicate, [
                        ...(draft.target === fillMissingClassification || canFillMissing
                          ? [{ value: fillMissingClassification, label: "Fill missing type or categories" }] : []),
                        { value: overrideDuplicates, label: "Override duplicates" },
                        { value: separateTransaction, label: "Add as separate transaction" },
                        { value: skipDuplicate, label: "Skip duplicate" },
                      ], (value) => value === skipDuplicate ? Message.PickMatch({ target: null })
                        : Schema.is(DuplicateTarget)(value) ? Message.PickMatch({ target: value }) : undefined),
                    editSelect("type", "Transaction type", draft.type,
                       typesForAmount(editing.cents).map((type) => ({
                         value: type, label: transactionLabels[type], icon: transactionTypeIcon(type),
                       })),
                      (value) => {
                        const type = Schema.decodeUnknownOption(TransactionType)(value);
                        return type._tag === "Some" ? Message.Classify({ type: type.value }) : undefined;
                      }),
                     h.fieldset.class("mt-3 min-w-0").children(
                       h.legend.class("text-sm font-medium").children("Categories"),
                       h.div.class("grid gap-x-3 gap-y-2 pt-2 sm:grid-cols-2").children(
                         categoryItems.map((category) => Checkbox(h, {
                           key: category,
                           props: { checked: draft.categories.includes(category) },
                           onEmit: { Toggled: ({ checked }) => Message.ToggleCategory({ category, checked }) },
                           view: (checkbox) => CheckboxLabel(h).children(
                             CheckboxRoot(h, checkbox).attr("aria-label", category).children(CheckboxIndicator(h, checkbox)),
                             categoryIcon(category)(h, { size: 15 }),
                             category,
                           ),
                         })),
                       ),
                     ),
                  ),
                  DialogFooter(h).children(
                    Button(h, { variant: "outline", onPress: Message.CloseEditor() }).children("Cancel"),
                    Button(h, { props: { type: "submit" } }).children("Save changes"),
                  ),
                ),
            ),
          ),
        ) ?? h.span.attr("hidden", ""),
      }),
    );
  },
});
