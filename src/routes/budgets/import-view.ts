import { ArrowLeft, FolderOpen } from "@krak-stack/registry/lucide-effect";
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
import { BudgetAccounts, CreateBudgetAccount, ImportBudget, PreviewBudget, UpdateBudgetAccount } from "@/services/budgets/client";
import { BudgetAccount, budgetCategories, BudgetAssetId, BudgetAssetRequest, BudgetImportResult, BudgetPreview, BudgetStatementMime, NewBudgetAccount, TransactionType, typesForAmount } from "@/services/budgets/schema";
import { BudgetImportSearch } from "./route";
import { AccountsTable } from "./accounts-table";
import { categoryIcon, dollars, statementTable, transactionLabels } from "./table";
import { BudgetsView } from "./view";

const EditorSelect = Schema.Literals(["account", "type"]);
const AccountField = Schema.Literals(["name", "notes", "url"]);
const AccountDraft = Schema.Struct({
  id: Schema.NullOr(Schema.String), name: Schema.String, notes: Schema.String, url: Schema.String,
  logoAssetId: Schema.NullOr(BudgetAssetId),
});
export const BudgetCreateKind = Schema.Literals(["statement", "account"]);
export const BudgetCreateRequest = Schema.Struct({ kind: BudgetCreateKind, sequence: Schema.Number });
const EditDraft = Schema.Struct({
  index: Schema.Int, type: TransactionType, categories: Schema.Array(Schema.String),
});

const Message = UiSchema.TaggedEnum({
  OpenStatement: {},
  OpenAccount: {},
  EditAccount: { account: BudgetAccount },
  LeftReview: {},
  RestoreSelection: {},
  CloseStatement: {},
  Account: { id: Schema.String },
  AccountDetails: { id: Schema.NullOr(Schema.String) },
  AccountField: { field: AccountField, value: Schema.String },
  AccountLogo: { assetId: Schema.NullOr(BudgetAssetId) },
  SaveAccount: {},
  AccountSaved: { account: BudgetAccount },
  Choose: { assetId: Schema.String },
  Preview: {},
  Previewed: { preview: BudgetPreview },
  Failed: { error: Schema.String },
  Selection: { ids: Schema.Array(Schema.String) },
  EditRow: { index: Schema.Int },
  CloseEditor: {},
  ApplyEdit: {},
  OpenSelect: { field: Schema.NullOr(EditorSelect) },
  Classify: { type: TransactionType },
  ToggleCategory: { category: Schema.String, checked: Schema.Boolean },
  Save: {},
  Saved: { result: BudgetImportResult },
});

const initial = {
  statementOpen: false, accountId: "", assetId: "", preview: null, busy: false, error: "", notice: "",
  accountDraft: null, addedAccount: null, accountOnly: false, accountDetailsId: null,
  excluded: [], editing: null, openSelect: null,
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
    accountDraft: Schema.NullOr(AccountDraft), addedAccount: Schema.NullOr(BudgetAccount),
    accountOnly: Schema.Boolean,
    accountDetailsId: Schema.NullOr(Schema.String),
    busy: Schema.Boolean, error: Schema.String, notice: Schema.String,
    editing: Schema.NullOr(EditDraft), openSelect: Schema.NullOr(EditorSelect),
    excluded: Schema.Array(Schema.Number),
  }),
  message: Message,
  queries: {
    accounts: {
      query: BudgetAccounts, restore: false,
      args: ({ model, props }) => model.statementOpen || props.search?.tab === "accounts" ? {} : undefined,
    },
    library: {
      query: AssetList, restore: false,
      args: ({ model }) => model.statementOpen
        ? { scopeKey: "planner-owner:intake", showFiles: model.accountDraft !== null }
        : undefined,
    },
  },
}).make({
  init: ({ props }) => ({
    ...initial, statementOpen: props.review,
    accountId: props.search?.accountId ?? "", assetId: props.search?.assetId ?? "",
  }),
  onPropsChange: (props, previous) => {
    if (props.create && props.create.sequence !== previous.create?.sequence)
      return props.create.kind === "account" ? Message.OpenAccount() : Message.OpenStatement();
    if (previous.review && !props.review) return Message.LeftReview();
    if (props.review && (!previous.review || props.search?.accountId !== previous.search?.accountId ||
      props.search?.assetId !== previous.search?.assetId)) return Message.RestoreSelection();
  },
  update: {
    OpenStatement: ($) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, accountId: $.props.search?.accountId ?? $.model.accountId,
      assetId: $.props.search?.assetId ?? "",
      error: "", notice: "", accountDraft: null, openSelect: null, accountOnly: false,
    }),
    OpenAccount: ($) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, accountOnly: true,
      accountDraft: { id: null, name: "", notes: "", url: "", logoAssetId: null }, error: "", notice: "",
    }),
    EditAccount: ($, { account }) => $.model.busy ? $.model : $.evolve({
      statementOpen: true, accountOnly: true, accountDetailsId: null,
      accountDraft: {
        id: account.id, name: account.name, notes: account.notes ?? "", url: account.url ?? "",
        logoAssetId: account.logoAssetId,
      },
      error: "",
    }),
    LeftReview: ($) => $.evolve({ preview: null, assetId: "", editing: null, excluded: [], notice: "" }),
    RestoreSelection: ($) => {
      const { accountId = "", assetId = "" } = $.props.search ?? {};
      const { preview } = $.model;
      return preview?.accountId === accountId && preview.assetId === assetId ? $.model : $.evolve({
        accountId, assetId, statementOpen: true, preview: null, editing: null,
        excluded: [], notice: "", error: "", openSelect: null,
      });
    },
    CloseStatement: ($) => $.model.busy ? $.model : $.evolve({
      statementOpen: false, accountOnly: false, error: "", accountDraft: null, openSelect: null,
    }),
    Account: ($, { id }) => $.evolve({ accountId: id, error: "", openSelect: null }),
    AccountDetails: ($, { id }) => $.evolve({ accountDetailsId: id }),
    AccountField: ($, { field, value }) => $.model.accountDraft
      ? $.evolve({ accountDraft: { ...$.model.accountDraft, [field]: value }, error: "" }) : $.model,
    AccountLogo: ($, { assetId }) => $.model.accountDraft && !$.model.busy
      ? $.evolve({ accountDraft: { ...$.model.accountDraft, logoAssetId: assetId }, error: "" }) : $.model,
    SaveAccount: ($) => {
      const draft = $.model.accountDraft;
      if (!draft || $.model.busy) return $.model;
      const account = Schema.decodeUnknownOption(NewBudgetAccount)({
        name: draft.name.trim(), notes: draft.notes.trim() || null, url: draft.url.trim() || null,
        logoAssetId: draft.logoAssetId,
      });
      if (account._tag === "None")
        return $.evolve({ error: "Enter a valid account name and, if provided, an HTTP or HTTPS URL." });
      const result = Command.match({
        onSuccess: (account: typeof BudgetAccount.Type) => Message.AccountSaved({ account }),
        onFailure: (error: string) => Message.Failed({ error }),
      });
      const next = $.evolve({ busy: true, error: "" });
      return draft.id
        ? next.run(UpdateBudgetAccount.make({ accountId: draft.id, details: account.value }).pipe(result))
        : next.run(CreateBudgetAccount.make(account.value).pipe(result));
    },
    AccountSaved: ($, { account }) => {
      const edited = $.model.accountDraft?.id != null;
      const showAccounts = !edited && $.props.search !== null && !$.props.review;
      const next = $.evolve({
        accountId: edited ? $.model.accountId : account.id, addedAccount: account, accountDraft: null, busy: false,
        statementOpen: false, accountOnly: false,
        notice: !edited && !showAccounts ? "Account added." : "",
        preview: $.model.preview?.accountId === account.id
          ? { ...$.model.preview, account: account.name } : $.model.preview,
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
        PreviewBudget.make(request.value).pipe(Command.match({
          onSuccess: (preview) => Message.Previewed({ preview }),
          onFailure: (error) => Message.Failed({ error }),
        })),
      );
    },
    Previewed: ($, { preview }) => {
      const next = $.evolve({
        preview, statementOpen: false, busy: false, notice: "", editing: null, openSelect: null,
        excluded: preview.rows.flatMap((row, index) => row.possibleDuplicate ? [index] : []),
      });
      const selection = { accountId: preview.accountId, assetId: preview.assetId };
      const route = PlannerRoute.budgetImport({ search: $.props.search ?? {} });
      return next.run(($.props.review
        ? Router.patchSearch(PlannerRoute, route, selection)
        : Router.push(PlannerRoute, PlannerRoute.budgetImport({ search: { ...route.search, ...selection } }))
      ).pipe(Command.asNoop));
    },
    Failed: ($, { error }) => $.evolve({ busy: false, error }),
    Selection: ($, { ids }) => {
      const preview = $.model.preview;
      if (!preview || $.model.busy) return $.model;
      const selected = new Set(ids);
      return $.evolve({ excluded: preview.rows.flatMap((_, index) => selected.has(String(index)) ? [] : [index]) });
    },
    EditRow: ($, { index }) => {
      const row = $.model.preview?.rows[index];
      return !row || $.model.busy ? $.model : $.evolve({
        editing: { index, type: row.type, categories: row.categories }, openSelect: null,
      });
    },
    CloseEditor: ($) => $.evolve({ editing: null, openSelect: null }),
    OpenSelect: ($, { field }) => $.evolve({ openSelect: field }),
    Classify: ($, { type }) => $.model.editing
      ? $.evolve({ openSelect: null, editing: { ...$.model.editing, type } }) : $.model,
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
      if (!editing || !preview) return $.model;
      const { index, type, categories } = editing;
      return $.evolve({
        editing: null, openSelect: null,
        preview: {
          ...preview,
          rows: preview.rows.map((row, i) => i === index && typesForAmount(row.cents).includes(type)
            ? { ...row, type, categories } : row),
        },
      });
    },
    Save: ($) => {
      const { preview, busy, excluded } = $.model;
      if (!preview || busy || preview.alreadyImported || $.model.editing || $.model.statementOpen) return $.model;
      const rows = preview.rows.filter((_, index) => !excluded.includes(index)).map(({ date, description, cents, type, categories }) =>
        ({ date, description, cents, type, categories }),
      );
      if (!rows.length) return $.model;
      return $.evolve({ busy: true, error: "", openSelect: null }).run(
        ImportBudget.make({ accountId: preview.accountId, assetId: preview.assetId, hash: preview.hash, rows }).pipe(Command.match({
          onSuccess: (result) => Message.Saved({ result }),
          onFailure: (error) => Message.Failed({ error }),
        })),
      );
    },
    Saved: ($, { result }) => ({
      ...initial, accountId: $.model.accountId, addedAccount: $.model.addedAccount,
      notice: result.alreadyImported ? "This statement was already imported."
        : `Imported ${result.imported} ${result.imported === 1 ? "transaction" : "transactions"}.`,
    }),
  },
  view: (h, model) => {
    const { accountId: _accountId, assetId: _assetId, ...budgetSearch } = h.props.search ?? {};
    const accountsResult = h.queries.accounts;
    const loadedAccounts = accountsResult._tag === "Success" ? accountsResult.value : [];
    const accounts = model.addedAccount && !loadedAccounts.some(({ id }) => id === model.addedAccount?.id)
      ? [...loadedAccounts, model.addedAccount] : loadedAccounts;
    const selectedAccount = accounts.find(({ id }) => id === model.accountId);
    const accountDetails = accounts.find(({ id }) => id === model.accountDetailsId);
    const library = h.queries.library;
    const statements = library._tag === "Success"
      ? library.value.items.filter(({ mimeType }) => Schema.is(BudgetStatementMime)(mimeType)) : [];
    const logos = library._tag === "Success" ? library.value.items.filter(({ mimeType }) => mimeType.startsWith("image/")) : [];
    const preview = model.preview;
    const draft = model.editing;
    const editing = draft === null ? undefined : preview?.rows[draft.index];
    const categoryItems = [...new Set([...budgetCategories, ...(editing?.categories ?? [])])];
    const editSelect = (
      field: typeof EditorSelect.Type,
      label: string,
      value: string | null,
      items: readonly { value: string; label: string }[],
      picked: (value: string) => typeof Message.Type | undefined,
    ) => Select(h, {
      key: field,
      props: {
        value, items, open: model.openSelect === field, disabled: model.busy || items.length === 0,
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
          SelectValue(h, select, { class: "flex-1" }), SelectIcon(h, select),
        ),
        SelectPositioner(h, select)?.children(
          SelectPopup(h, select).children(items.map(({ label, value }) =>
            SelectItem(h, select, { value }).children(
              SelectItemText(h, select).children(label),
              SelectItemIndicator(h, select, { value }),
            ),
          )),
        ),
      ),
    });
    return h.div.class(h.props.search || model.notice ? "grid min-w-0 gap-4" : "contents").children(
      !h.props.review && h.props.search && BudgetsView(h, {
        props: { search: h.props.search, currentMonth: h.props.currentMonth },
        slots: {
          accounts: AccountsTable(h, {
            props: {
              rows: accounts,
              loading: accountsResult._tag === "Initial",
              ...(accountsResult._tag === "Failure" ? { error: "Could not load budget accounts." } : {}),
            },
            onEmit: (event) => event._tag === "Edit" ? Message.EditAccount({ account: event.account })
              : Message.AccountDetails({ id: event.id }),
          }),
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
      !model.statementOpen && model.error && h.p.attr("role", "alert").children(model.error),
      !model.statementOpen && model.busy && h.p.attr("role", "status").children("Saving transactions…"),
      preview && (preview.alreadyImported
        ? h.p.attr("role", "status").children("This statement was already imported for this account.")
        : h.p.class("text-sm").children(`Review ${preview.rows.length} extracted rows for ${preview.account}. Possible duplicates start unselected. Use the row’s Actions menu to edit it.`)),
         preview && !preview.alreadyImported && h.div.class("grid min-w-0 gap-3").children(
           statementTable(h, preview.rows, {
             excluded: model.excluded, busy: model.busy,
             selection: (ids) => Message.Selection({ ids }),
             edit: (index) => Message.EditRow({ index }),
           }),
           h.div.class("flex justify-end").children(
            Button(h, { props: { disabled: model.busy || model.excluded.length === preview.rows.length }, onPress: Message.Save() }).children("Confirm import"),
          ),
         ),
      ],
      Dialog(h, {
        key: "statement-picker",
        props: { open: model.statementOpen, disablePointerDismissal: model.busy },
        onEmit: (event) => event._tag === "RequestedClose" ? Message.CloseStatement() : undefined,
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
                      accounts.map(({ id, name }) => ({ value: id, label: name })),
                      (id) => accounts.some((account) => account.id === id) ? Message.Account({ id }) : undefined),
                    accountsResult._tag === "Failure" && h.p.attr("role", "alert").children("Could not load budget accounts."),
                    accountsResult._tag === "Success" && !accounts.length &&
                       h.p.class("text-muted-foreground").children("Create an account from Create → Budgets → Account before importing a statement."),
                    selectedAccount?.notes && h.p.class("whitespace-pre-wrap wrap-anywhere text-muted-foreground").children(selectedAccount.notes),
                    selectedAccount?.url && h.a.class("w-fit underline")
                      .attrs({ href: selectedAccount.url, target: "_blank", rel: "noopener noreferrer" })
                      .children("Open account URL"),
                  ),
                model.statementOpen && !model.accountOnly && AssetInput(h, {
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
                model.statementOpen && library._tag === "Failure" && h.p.attr("role", "alert").children("Could not load Assets. Check that document intake is enabled."),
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
         props: { open: !h.props.review && h.props.search?.tab === "accounts" && !!accountDetails },
        onEmit: (event) => event._tag === "RequestedClose" ? Message.AccountDetails({ id: null }) : undefined,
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
        props: { open: h.props.review && !!(draft && editing) },
        onEmit: (event) => event._tag === "RequestedClose" ? Message.CloseEditor() : undefined,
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
                    editSelect("type", "Transaction type", draft.type,
                      typesForAmount(editing.cents).map((type) => ({ value: type, label: transactionLabels[type] })),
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
