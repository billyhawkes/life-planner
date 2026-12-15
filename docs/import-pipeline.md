# Import pipeline and Cash Flow plan

## Assets is optional storage

Use **Assets → Upload** to keep, find, and download original files. Uploading or
deleting an asset does not create or delete transactions or workouts. The
file library accepts files up to 100 MiB and rejects ZIP uploads.
Use **Workouts → Import Apple Health** for Apple Health ZIPs; it sends the ZIP to
the workouts importer and does not store it in the file library. If convenient
later, **Choose from Assets** can send a stored statement to the same Cash Flow
importer.

## Workouts

**Workouts** (`/workouts`) keeps the Stats charts. Compatible files already in
Assets can be selected and imported from the Workouts header. Verify that retrying the
same archive and importing a newer, overlapping export do not duplicate
workouts or consume another planned session.

## Cash Flow

Build a monthly view of CAD income, expenses after refunds, and the difference.
Show investment contributions and withdrawals separately from net cash flow.
Paying a credit card or moving money between your accounts never adds spending,
even if only one side is imported. Count brokerage movements from the bank side
only; holdings, returns, and category limits are out of scope for v1.

Use the registry HTML **DataTable** for transactions. Default to newest first,
with search and filters for account, type, and category. Suggest optional
spending categories using local merchant rules. Leave uncertain matches
uncategorized and let users override the suggestion in the preview or table.
Category changes never change how a transaction counts.

## Statement import

1. Pick an account and upload a PDF from Cash Flow. Start with EQ Bank savings
   and BMO credit, then add Wealthsimple credit and Neo credit. Use redacted
   institution samples to validate each parser.
2. Show the statement period, extracted rows and signs, possible duplicates,
   and any unreadable pages or balance discrepancies. Compare extracted rows
   with statement totals when available; flag gaps in coverage so missing data
   doesn't look like low spending.
3. Let users correct classifications and categories or exclude rows before
   committing. Save the statement import and confirmed transactions together.
   The importer does not retain the original PDF; users can archive it in Assets.

### Data and idempotency

| Table | What it stores |
| --- | --- |
| Accounts | Institution and account name. |
| Statement imports | Account, statement period, SHA-256 of the original bytes, and import timestamp. |
| Transactions | Account, optional import, posted date, description, signed CAD cents, type, and optional category. |

- Make `(account, file hash)` unique in the database. Retrying a successful
  import, including concurrent confirmation or a renamed copy, returns the
  existing import without adding rows or overwriting edits.
- Across different files, use stable source transaction IDs where available.
  Otherwise flag a matching account, date, amount, and description for review;
  don't automatically merge legitimate repeat purchases.
- Group by posted calendar month. Unknown classifications stay out of totals
  and are shown as needing review.

## Delivery order

1. Verify upload, publication, download, and deletion in Assets with a private
   S3-compatible bucket.
2. Move workout stats and imports to Workouts.
3. Ship the EQ Bank and BMO import preview, transaction table, and Cash Flow
   dashboard together. Test repeat imports, overlapping statements, refunds,
   card payments, investment transfers, and category overrides.
4. Validate and add Wealthsimple and Neo statement layouts.
