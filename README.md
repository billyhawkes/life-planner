# Life Planner

A local, single-user planner for tasks, habits, projects, time tracking, and Apple Health workouts. Built with Bun, Effect UI HTML, and PostgreSQL.

## Quick start

### Local workerd preview

The root [Alchemy entry point](alchemy.run.ts) runs **Notes only** on two
workerd pods in kind, with D1, R2 and Effect Cluster. Install Bun 1.5+, Node 24,
Docker, kind, kubectl and Git, then run:

```sh
bun install --frozen-lockfile
bun run dev
```

Open [Notes](http://127.0.0.1:30691/notes). The command loads a pinned Alchemy
source revision for the unpublished workerd provider, builds the client,
deploys and smoke-tests the preview, then exits. Run it again after edits.
`bun run deploy:plan` previews changes; `bun run deploy` applies them locally.
`bash workerd/run.sh destroy` deletes the preview cluster **and its data**.

### Full app with Bun and local PostgreSQL

Install [Bun](https://bun.sh/) 1.5 or later, [kind](https://kind.sigs.k8s.io/),
[kubectl](https://kubernetes.io/docs/tasks/tools/), and [Helm](https://helm.sh/).
Start Docker, then run from Life Planner:

```sh
bun install --frozen-lockfile
bun run dev:bun
```

Open [localhost:3000](http://localhost:3000). The first run can take a few
minutes: Alchemy creates a dedicated kind cluster, installs CloudNativePG, and
starts PostgreSQL. It forwards the database to `127.0.0.1:55432` and starts
Vite with hot reload. The app runs migrations automatically. This command
doesn't need a `.env` file or Cloudflare credentials. Document intake is off.
The full app uses `alchemy.bun.ts` for local dev and production. The bundled
[`@billyhawkes/homelab-platform`](vendor/homelab-platform) package supplies
the Kubernetes target and installs the CNPG operator on kind. Life Planner
declares the `life-planner/postgres` CNPG cluster, database, and role in each
environment. Alchemy defaults to
`dev_$USER` for development. Stages starting with `dev_` and the explicit
`local` stage use kind and local Alchemy state.

If you have an existing local `postgres-system/postgres-local` cluster, export
any data you want to keep before running `bun run dev:bun`. The namespace change
replaces the old local database with a fresh one.

Press Ctrl+C to stop Vite and the port forward. The cluster and its data stay
available for the next run. To remove the local cluster **and delete its
database data**, replace `dev_yourname` with the stage printed when you started
Alchemy:

```sh
bunx --no-install alchemy destroy alchemy.bun.ts --stage dev_yourname
```

### With an existing database

Install [Bun](https://bun.sh/) 1.5 or later and have a PostgreSQL database ready.

```sh
bun install --frozen-lockfile
cp .env.example .env
# Set DATABASE_URL in .env.
bun run dev:vite
```

Open [localhost:3000](http://localhost:3000). One Vite process serves both the app and API, with hot reload. Database migrations run automatically before requests are handled.

Effect UI DevTools is enabled by default on localhost in development, except on
the Assets page. It uses the shared server at `http://127.0.0.1:4774`. Recordings
can include account details, transactions, and filenames, and are readable
through the local DevTools MCP endpoint.

`bun run lint` runs type-aware Oxlint with the Effect rules, locally and in CI.

To import workouts, open **Create → Workout**, then select **Import Apple Health**.
You can also choose a compatible file already saved in Assets when document
intake is enabled.

## Document intake

Run `bun run dev:vite` with an existing database; it reads `.env`. For local
Assets, use either a private development R2 bucket with bucket-scoped credentials
or local RustFS.
Never point your local app at the production bucket. Use
`bun run dev:fixture` to generate `tmp/apple-health-fixture.zip`, then select
it in **Create → Workout → Import Apple Health** to import one synthetic workout.

**Assets** in the sidebar opens a private KrakStack library for
original statements and exports. You can upload files in batches, search by
filename, download originals, and delete files. Uploading does not add
transactions to the planner or run the Apple Health importer. Use
**Create → Assets → Upload files** for original files. In the workout import dialog, upload an
Apple Health ZIP directly or pick an existing ZIP or workout JSON file from Assets. The file
library does not accept new ZIP uploads.

Intake is off by default. To enable it:

1. Set `SITE_URL` to the exact URL you use to open the planner. Use Cloudflare
   Access with a private origin outside local development; the app does not
   prompt for a separate Assets password.
2. Set `S3_BUCKET` and the `AWS_*` settings in [`.env.example`](.env.example) for a **private**
   bucket on a different origin from the planner. The storage endpoint must be
   reachable by the app and your browser; allow `PUT` and the `Content-Type`
   header in the bucket's CORS rules for the planner origin. Keep public access
   disabled and expire abandoned objects under `scan-staging/`, not published files.
   For R2, set `AWS_REGION=auto` and `AWS_ENDPOINT_URL` to the account's R2 S3
   endpoint. Set the bucket's allowed origin to your `SITE_URL` (for example,
   `http://localhost:3000`).
3. Set `ASSETS_ENABLED=true` and restart the planner.
4. Open **Assets**. Outside localhost, sign in through Access first.

To use an existing local RustFS service, set
`AWS_ENDPOINT_URL=http://127.0.0.1:9000`, `AWS_REGION=us-east-1`, and
`S3_BUCKET=planner-local-assets` in `.env`. Use your local RustFS credentials.
Create a private bucket for this app and allow your `SITE_URL` in its CORS
settings. Then run `bun run dev:vite`; this repo doesn't start a storage service.

The app creates the Assets and workflow tables in PostgreSQL when intake starts.
Assets verifies each upload's size and checksum before publication. Uploads are
not scanned for malware, so upload only files you trust. Local development
defaults to a single workflow runner. On Kubernetes the two planner pods
coordinate background work through Effect Cluster and shared PostgreSQL.
Originals live in the bucket and document metadata lives in PostgreSQL.
Protect both in your backups.

See the [import pipeline and Cash Flow plan](docs/import-pipeline.md) for the
workout and statement import flows.

### Import a budget statement

1. In **Create → Budgets → Account**, create an account with a name and optional
   notes and a URL. Saved accounts appear in the **Accounts** tab.
2. Open **Create → Budgets → Statement** and select the account. Upload a PDF or CSV, or
   select an existing asset. New files are saved to Assets.
3. Preview the transactions and confirm. Reimporting the same bytes for the
   same account won’t add rows, even under a different filename.

PDF statement import reads selectable text locally with `unpdf`. If a PDF
layout cannot be read or reconciled, use a UTF-8 CSV with
`date,description,amount` headers, ISO dates (`YYYY-MM-DD`), and signed CAD
amounts. `type` and `category` are optional. The original stays in Assets.

## Deployment

[`alchemy.bun.ts`](alchemy.bun.ts) manages production Life Planner on Kubernetes,
including its dedicated CloudNativePG cluster and a private R2 bucket for Assets
and Barman backups.
See the [deployment guide](docs/deployment.md) for setup and migration from shared Postgres.

## Where to make changes

| To change                       | Start here                                                                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A page’s URL or content         | Each folder in [`src/routes/`](src/routes/) has a `route.ts` for the URL and a `view.ts` for the page.                                        |
| Navigation or the shared layout | [`src/router.ts`](src/router.ts) combines the routes; [`src/app/app.ts`](src/app/app.ts) renders the matching view inside the planner layout. |
| Shared UI                       | [`src/components/`](src/components/) contains widgets used by multiple pages, such as the timeline and editor.                                |
| What the app reads or saves     | [`src/app/`](src/app/) coordinates queries and commands; each feature’s `client/` in [`src/services/`](src/services/) handles its writes.     |
| API behavior or database access | [`src/api.ts`](src/api.ts) defines the API; [`src/services/`](src/services/) implements it.                                                   |

## Development commands

| Command                                                     | Purpose                                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `bun run dev`                                               | Deploy and verify the local workerd Notes preview. |
| `bun run dev:bun`                                           | Start local CloudNativePG and the full app with Alchemy. |
| `bun run dev:vite`                                          | Start the app and API with your configured database.                                                              |
| `bun run test`                                              | Run backend and UI tests. Use a separate `TEST_DATABASE_URL` for database tests.                                  |
| `bun run test:ui`                                           | Run the Effect UI tests with Bun. No browser or database required.                                                 |
| `bun check` | Type-check the project. |
| `bun run lint`                                              | Run Bun's built-in linter.                                                                                        |
| `bun run build` then `bun run preview`                      | Build and serve the production app.                                                                               |

See [`.env.example`](.env.example) for configuration and [`/api/docs`](http://localhost:3000/api/docs) for the API reference.
