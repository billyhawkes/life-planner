# Training Ledger

A local Apple Health workout dashboard built with **Bun, Effect, and Effect UI**.
Plan and edit workouts, review weekly sessions, browse a calendar, and compare
running/cycling pace and distance. Search workouts and daily habits, displayed
as cards grouped by day.

The planner is a client-rendered app. `@effect/ui` handles typed routes, cached
queries, commands, and subscriptions. `@effect/ui-kit` provides unstyled controls
for navigation, dialogs, forms, the calendar, and file uploads.

The browser reads and writes data through the typed Effect HTTP API. PostgreSQL
access and migrations still use Effect SQL. The planner requires JavaScript and
is intended for local, single-user use.

## Quick start

Requires Bun **1.4.0 or newer** (for `Bun.XML`) and PostgreSQL.

```sh
bun install
cp .env.example .env
# Set DATABASE_URL in .env to your PostgreSQL database.
bun run dev
```

Open <http://localhost:3010>. Migrations run automatically before the server
starts. `bun run db:migrate` also runs them explicitly.

In development, open **DevTools** in the top-right corner to inspect
messages, commands, and state or step through the timeline. The overlay is
excluded from production builds.

The development command uses a dedicated port and disables service-worker
registration, so its offline cache cannot affect another project on port 3000.
Service workers are enabled only when `NODE_ENV=production` (set by `bun start`,
`bun run preview`, and the Docker image). Existing workers must be unregistered
once through browser DevTools; changing the development command does not remove
workers previously installed on another origin.

| Variable            | Purpose                                                      |
| ------------------- | ------------------------------------------------------------ |
| `DATABASE_URL`      | PostgreSQL connection for the app and importer               |
| `PORT`              | HTTP port; defaults to `3000`; `bun run dev` sets `3010`     |
| `SITE_URL`          | MCP's loopback API URL; defaults to `http://localhost:$PORT` |
| `TZ`                | Calendar timezone; defaults to `America/New_York` (EST/EDT)  |
| `TEST_DATABASE_URL` | Separate PostgreSQL database for integration tests           |

For a production build:

```sh
bun run build
bun run preview
```

The production output in `dist/` contains the Bun server bundle and generated
application icon assets. Run it with `NODE_ENV=production bun dist/server.js`; no frontend build
server is required. `bun start` runs the source without watch mode.

## Import Apple Health

Open **Menu**, then drop your exported ZIP into **Import Apple Health** or click
**Choose ZIP**. The browser uploads the file (up to 2 GB) and displays the imported
workout count. Large exports may take a few minutes.

The importer streams `apple_health_export/export.xml` through `@zip.js/zip.js`, extracts
individual workout elements, and parses them with `Bun.XML.parse`. It stores
only workout summaries, without loading the complete export into memory.
The ZIP is uploaded to the local server and temporarily stored during processing,
then removed automatically. Clinical records and workout routes are not imported.

Imports are transactional and idempotent. Stable workout identities are upserted.
New imports match the nearest planned session of the same activity within 12
hours and retain its notes. Re-imports preserve existing notes and fill in
available distance, energy, and heart-rate data.

## Database migrations

`src/db/index.ts` composes the Effect PostgreSQL client and migration layer.
`src/db/migrations.ts` defines numbered Effect SQL migrations, recorded in
`effect_sql_migrations` and applied transactionally.

The initial migration adopts existing `workouts` tables created by Drizzle,
including the original text-date schema. Existing workout data is retained;
there is no reset or re-import step. Add subsequent numbered migrations rather
than modifying a migration that has already run.

## Endpoints

- Dashboard: `/` (`/workouts` redirects to the planner)
- Workout JSON API: `GET /api/workouts`, `POST /api/workouts`, `PATCH /api/workouts/:id`
- Summary: `/api/workouts/summary?days=28`
- OpenAPI: `/api/openapi.json`
- API documentation: `/api/docs`
- MCP: `/api/mcp` (tools generated from public domain APIs)
- Health: `/api/health`, `/api/health/live`, `/api/health/ready`, `/api/health/startup`

## Project layout

- `src/server.ts` — Bun HTTP entry point
- `src/app.ts` — Effect HTTP/API route composition
- `src/services/workouts/api.group.ts` — JSON API, page, form, and CSV endpoint contracts
- `src/services/workouts/api.builder.ts` — JSON and browser HTTP handlers
- `public/index.html-template` — app shell
- `src/services/workouts/helpers.ts` — view options, formatting, URLs, and CSV output
- `src/browser/` — Effect UI app, typed routing, queries, commands, and UI Kit views
- `public/basecoat-1.3.0.min.css` — self-hosted Basecoat stylesheet; no Basecoat JavaScript
- `src/services/workouts/` — workout service and typed JSON API
- `src/db/` — PostgreSQL layers and migrations
- `scripts/` — migration utility

## Checks

```sh
bun run test
bun check
bun check --project tsconfig.browser.json
bun lint
bun fmt
bun run build
```

`bun run test` runs both suites. UI tests use Effect UI’s `HtmlPlay` with
Vitest (`bun run test:ui`, Node.js 24 recommended). They run without a browser
or database. Backend tests run with `bun run test:backend`.

Database integration tests require `TEST_DATABASE_URL` and are skipped when it
is absent. They apply migrations and clean up only their own fixture rows.
Never point them at the application database.
