# Import pipeline

## Assets

Assets keeps original files in a private bucket. After verifying and
publishing an upload, the Assets workflow automatically extracts searchable
text with Xberg. Uploading or deleting an asset does not create or delete
budget transactions or workouts. Assets accepts files up to 100 MiB and
rejects ZIP uploads.

## Workouts

Use **Create → Workout → Import Apple Health** for an Apple Health ZIP. This sends
the ZIP directly to the workout importer without storing it in Assets.
Compatible files that are already stored in Assets can be selected from
the same dialog.

## Budgets

The monthly overview shows CAD income, spending after refunds, and net
cash flow. Investments are shown separately; transfers and unclassified
rows do not affect cash flow. The **Transactions** tab defaults to newest
first and supports search, sorting, filters, and pagination. The **Accounts**
tab lists saved account names, notes, and clickable URLs.

1. Create the account with **Create → Budgets → Account** if needed. Then open
   **Create → Budgets → Statement** and select the saved account.
2. Upload a PDF or CSV in the statement dialog, or select an existing asset.
   New uploads are saved to Assets and processed by Xberg. If processing has
   finished, **Preview statement** closes the dialog and opens the review page.
   Otherwise retry shortly.
3. Review the posted dates, amounts, and possible duplicates in the
   preview table. Use **Actions → Edit** to change a transaction type or
   suggested categories. You can select more than one, such as Software and
   Subscription. Uncheck any rows you want to exclude, then confirm.

Edit the built-in [merchant catalog](../src/services/budgets/merchants.csv)
to change category suggestions. Its columns are `alias,match,category`.
Use `exact` by default, `starts_with` for a descriptor with a variable
suffix, or `contains` for a whole-word phrase anywhere in the descriptor.
Exact matches win, followed by the longest matching prefix, then the first
matching phrase in file order. Matching ignores case, accents, and punctuation
differences that only affect word separators.

The catalog ships with each release; no database setup or per-environment
catalog is needed. Explicit transaction CSV categories are preserved, and
unknown merchants are left uncategorized unless a transaction type supplies
a default. Categories do not change how transactions affect cash flow.

PDF support covers the tested EQ Bank savings, Neo credit, and Wealthsimple
credit layouts, with reconciliation against statement totals. A basic text
PDF headed `Date Description Amount` with one ISO-dated row per line also
works. Use a CSV for scanned PDFs, BMO, or other unsupported layouts.

CSV requires `date,description,amount` headers, ISO dates (`YYYY-MM-DD`),
and signed CAD amounts: positive for money in, negative for money out.
Optional `type` values are `income`, `expense`, `refund`, `transfer`,
`investment-contribution`, `investment-withdrawal`, and `unclassified`.
Use the optional `categories` column for semicolon-separated labels, or
`category` for a single label. The importer waits for Assets processing
and then reads the original CSV to preserve quoted cells and delimiters.
Statements are limited to 5 MB and 2,000 transactions.

The import receipt records the source asset ID and the SHA-256 verified by
Assets. A unique account/checksum constraint prevents repeat imports,
including concurrent confirmation and renamed copies. Overlapping files
are flagged by matching account, date, amount, and description. Those rows
start deselected; repeated purchases within one statement are not merged.
