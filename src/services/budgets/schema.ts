import { Schema } from "effect";

export const BudgetStatementMime = Schema.Literals(["application/pdf", "text/csv"])
  .annotate({ identifier: "BudgetStatementMime" });

export const budgetCategories = [
  "Groceries", "Dining", "Transport", "Housing", "Utilities", "Health",
  "Shopping", "Entertainment", "Software", "Subscription", "Travel",
  "Income", "Interest", "Bank fees", "Transfers", "Investments", "Other",
] as const;

const BudgetAccountName = Schema.Trimmed.check(
  Schema.isMinLength(1), Schema.isMaxLength(100),
).annotate({ identifier: "BudgetAccountName" });

export const BudgetAccountUrl = Schema.Trimmed.check(
  Schema.isMaxLength(2048),
  Schema.makeFilter((value) =>
    URL.canParse(value) && ["https:", "http:"].includes(new URL(value).protocol),
  ),
).annotate({ identifier: "BudgetAccountUrl" });

export const BudgetAccountId = Schema.String.check(Schema.isUUID()).annotate({ identifier: "BudgetAccountId" });
export const BudgetAssetId = Schema.String.check(Schema.isUUID()).annotate({ identifier: "BudgetAssetId" });
export const NewBudgetAccount = Schema.Struct({
  name: BudgetAccountName,
  notes: Schema.NullOr(Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(4000))),
  url: Schema.NullOr(BudgetAccountUrl),
  logoAssetId: Schema.NullOr(BudgetAssetId),
}).annotate({ identifier: "NewBudgetAccount" });

export const BudgetAccount = Schema.Struct({
  id: BudgetAccountId,
  ...NewBudgetAccount.fields,
}).annotate({ identifier: "BudgetAccount" });

export const UpdateBudgetAccountRequest = Schema.Struct({
  accountId: BudgetAccountId,
  details: NewBudgetAccount,
}).annotate({ identifier: "UpdateBudgetAccountRequest" });

export const PostedDate = Schema.String.check(
  Schema.isPattern(/^[1-9]\d{3}-\d{2}-\d{2}$/),
  Schema.makeFilter((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
).annotate({ identifier: "BudgetPostedDate" });

export const TransactionType = Schema.Literals([
  "unclassified", "income", "expense", "refund", "transfer",
  "investment-contribution", "investment-withdrawal",
]).annotate({ identifier: "BudgetTransactionType" });

export const MerchantCatalog = Schema.TupleWithRest(
  Schema.Tuple([Schema.Tuple([
    Schema.Literal("alias"), Schema.Literal("match"), Schema.Literal("category"), Schema.Literal("type"),
    Schema.Literal("direction"),
  ])]),
  [Schema.Tuple([
    Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
    Schema.Literals(["exact", "starts_with", "contains"]),
    Schema.Literals(budgetCategories),
    Schema.optionalKey(Schema.Union([TransactionType, Schema.Literal("")])),
    Schema.optionalKey(Schema.Literals(["credit", "debit", ""])),
  ])],
).annotate({ identifier: "BudgetMerchantCatalog" });

export const typesForAmount = (cents: number): readonly (typeof TransactionType.Type)[] => [
  "unclassified", "transfer",
  ...(cents > 0
    ? ["income", "refund", "investment-withdrawal"] as const
    : ["expense", "investment-contribution"] as const),
];

export const BudgetRow = Schema.Struct({
  date: PostedDate,
  description: Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
  cents: Schema.Int.check(Schema.isBetween({ minimum: -1_000_000_000, maximum: 1_000_000_000 }), Schema.makeFilter((n) => n !== 0)),
  type: TransactionType,
  categories: Schema.Array(Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(80))),
}).check(
  Schema.makeFilter(({ cents, type }) => typesForAmount(cents).includes(type)),
).annotate({ identifier: "BudgetImportRow" });

export const BudgetTransactionId = Schema.String.check(Schema.isUUID()).annotate({ identifier: "BudgetTransactionId" });

export const BudgetTransaction = Schema.Struct({
  ...BudgetRow.fields,
  id: Schema.String,
  account: BudgetAccountName,
  accountLogoAssetId: Schema.NullOr(BudgetAssetId),
}).annotate({ identifier: "BudgetTransaction" });
export type BudgetTransaction = typeof BudgetTransaction.Type;

const FileHash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
export const BudgetAssetRequest = Schema.Struct({
  accountId: BudgetAccountId,
  assetId: BudgetAssetId,
}).annotate({ identifier: "BudgetAssetRequest" });

export const maxBudgetRows = 2000;
export const maxBudgetBytes = 5 * 1024 ** 2;

export const BudgetMatch = Schema.Struct({
  ...BudgetRow.fields,
  id: BudgetTransactionId,
}).annotate({ identifier: "BudgetTransactionMatch" });

const BudgetConfirmationId = Schema.String.check(Schema.isUUID()).annotate({ identifier: "BudgetConfirmationId" });

export const BudgetPreview = Schema.Struct({
  ...BudgetAssetRequest.fields,
  account: BudgetAccountName,
  hash: FileHash,
  confirmationId: BudgetConfirmationId,
  matchGroups: Schema.Array(Schema.Array(BudgetMatch)),
  rows: Schema.Array(Schema.Struct({
    ...BudgetRow.fields,
    matchGroup: Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  })),
}).annotate({ identifier: "BudgetPreview" });

export type BudgetPreview = typeof BudgetPreview.Type;

export const budgetMatches = (preview: BudgetPreview, row: BudgetPreview["rows"][number]) =>
  row.matchGroup === null ? [] : preview.matchGroups[row.matchGroup] ?? [];

const BudgetExpectedMatch = Schema.Struct({
  id: BudgetTransactionId,
  type: BudgetRow.fields.type,
  categories: BudgetRow.fields.categories,
}).annotate({ identifier: "BudgetExpectedMatch" });

const BudgetSelectedRow = BudgetRow.mapFields((fields) => ({
  ...fields,
  sourceIndex: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxBudgetRows - 1 })),
  updateMatch: Schema.optionalKey(BudgetExpectedMatch),
  updateMatches: Schema.optionalKey(Schema.NonEmptyArray(BudgetExpectedMatch)),
  allowDuplicate: Schema.optionalKey(Schema.Literal(true)),
}), { unsafePreserveChecks: true }).annotate({ identifier: "BudgetSelectedRow" });

export const BudgetConfirmation = Schema.Struct({
  ...BudgetAssetRequest.fields,
  hash: FileHash,
  confirmationId: BudgetConfirmationId,
  rows: Schema.Array(BudgetSelectedRow).check(Schema.isMinLength(1), Schema.isMaxLength(maxBudgetRows)),
}).annotate({ identifier: "BudgetConfirmation" });

export const BudgetImportResult = Schema.Struct({
  imported: Schema.Int,
  updated: Schema.Int,
  skipped: Schema.Int,
}).annotate({ identifier: "BudgetImportResult" });

export class BudgetImportError extends Schema.TaggedError<BudgetImportError>()(
  "BudgetImportError",
  { message: Schema.String },
  { httpApiStatus: 400 },
) {}
