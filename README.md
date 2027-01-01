# Life Planner

Life Planner is a single-user Effect UI app for tasks, projects, notes, habits,
time tracking, workouts and budgets. Vite builds the browser app. A self-hosted
workerd Worker serves the build and the [HTTP API](src/api.ts). D1 stores
planner records and R2 stores original files, both backed by Versity.
The `/api/mcp` endpoint requires a client that supports the stateless
MCP `2026-07-28` protocol.

## Local development

Install Bun 1.5+, Node 24, Docker, kind and kubectl. Start Docker, then run:

```sh
bun install --frozen-lockfile
bun run dev
```

Open [Life Planner](http://localhost:5173/) or the
[API reference](http://localhost:5173/api/docs). `bun run dev` starts the
pinned Alchemy CLI in dev mode on the `local` stage. Vite reloads browser
edits and forwards `/api` to workerd on kind. Alchemy watches the stack
and its imported modules. Restart dev after changing SQL migrations or
the merchant CSV.

Ctrl+C stops Vite and Alchemy's watcher. The kind cluster and its D1
and R2 data persist. **`bun run destroy` deletes the local cluster and its data.**

- `bun run deploy` builds the app and deploys it to the same [kind preview](http://127.0.0.1:3000/).
- `bun run deploy:plan` previews local changes.
- `bun run build` checks types and builds the client.
- `bun run test` runs backend tests with SQLite and Effect UI tests.
- `bun run dev:fixture` creates `tmp/apple-health-fixture.zip` for
  **Search or create → New workout → Import Apple Health**.

Use **Cmd/Ctrl+K** to search actions, pages, tasks, projects and notes, even
while typing on a note page. Outside
text fields and dialogs, press **T** for a task, **N** for a note, **P** for a
project, **H** for a habit, **W** for a workout or **B** for a time block.

In a description, type **@** at the start of a line or after a space to search
for a task, project or note. Escape keeps the literal **@**. You can also use
**Insert reference** in the toolbar. Select text and choose **New task from text** to replace
it with a clickable chip when you save the task. **Cmd/Ctrl+Shift+Enter** uses
the selection or the current paragraph. Click a reference to edit it in a dialog.

Upload original files in **Assets**. To import transactions, create an account
in **Search or create → New account**, then choose **Import statement** and preview a PDF
or CSV. CSV files use `date,description,amount` with ISO dates and signed CAD
amounts. Confirm the selected rows to save them.

## Homelab

[Alchemy](alchemy.run.ts) targets the `desktop-02` kubeconfig context and
`life-planner` namespace. Bun installs a pinned Alchemy revision for the
unpublished workerd provider. Preserve the deployment
state in `.alchemy/planner` and back up the Versity volume separately.

Add new SQL files to `src/db/migrations`. Alchemy applies pending files on
deploy and tracks them in `__alchemy_migrations`. Leave applied files unchanged.
On both clusters, the CLI [forwards requests](infra/port-forward.ts) to the
private worker service through `kubectl` on loopback. This lets Alchemy reach
the [D1 admin Worker](https://alchemy.run/workerd/d1#how-a-deploy-reaches-the-database).
The admin forward closes after five idle seconds or when the command exits.

`bun run deploy:production:plan` previews both stacks. `bun run deploy:production`
applies Cloudflare first, then Kubernetes. Use the `life-planner-prod` Alchemy
profile (default) and registry push access to `ghcr.io/billyhawkes`. The cluster
needs pull access. The namespace and Longhorn claim are retained on removal.
Over Tailscale, use the [verified SSH tunnel and temporary kubeconfig](https://github.com/billyhawkes/nixconf/blob/main/infra/LIFE-PLANNER.md#connecting-over-tailscale).
The pinned Kubernetes provider ignores the kubeconfig TLS server-name override.

[`LifePlannerEdge`](edge.run.ts) owns the proxied DNS record and Cloudflare
Access application, including OAuth. Access is the only login and is retained
on removal. `bun run edge:plan` and `bun run edge:deploy` target Cloudflare
alone. This stack uses Cloudflare state and the published Alchemy CLI.

`nixconf` owns the shared identity provider, administrator policy, tunnel and
connectors. Its `MediaServer` stack reads the planner hostname and origin from
`LifePlannerEdge/production`. After changing [the route](infra/production.ts),
deploy the planner, then plan and apply `MediaServer` to refresh tunnel ingress.
Keep the existing Access protection in place throughout any hostname migration.
