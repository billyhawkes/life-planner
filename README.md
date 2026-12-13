# Life Planner

A local, single-user planner for tasks, habits, goals, time tracking, and Apple Health workouts. Built with Bun, Effect UI HTML, and PostgreSQL.

## Quick start

Install [Bun](https://bun.sh/) 1.4 or later and have a PostgreSQL database ready.

```sh
bun install --frozen-lockfile
cp .env.example .env
# Set DATABASE_URL in .env.
bun run dev
```

Open [localhost:3000](http://localhost:3000). One Vite process serves both the app and API, with hot reload. Database migrations run automatically before requests are handled.

To import workouts, open **Menu → Import Apple Health** and choose your Apple Health export ZIP.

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
| `bun run dev`                                               | Start the app and API on port `3000` by default.                                                                  |
| `bun run test`                                              | Run backend and UI tests. Use a separate `TEST_DATABASE_URL` for database tests.                                  |
| `bun run test:ui`                                           | Run the Effect UI Play and Scene tests with Vitest. No browser or database required.                               |
| `bun check` and `bun check --project tsconfig.browser.json` | Type-check the server and browser code.                                                                           |
| `bun run lint`                                              | Run Oxlint.                                                                                                       |
| `bun run build` then `bun run preview`                      | Build and serve the production app.                                                                               |

See [`.env.example`](.env.example) for configuration and [`/api/docs`](http://localhost:3000/api/docs) for the API reference.
