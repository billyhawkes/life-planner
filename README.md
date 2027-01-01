# Life Planner

Life Planner is a single-user Effect UI app for tasks, projects, notes, habits,
time tracking, workouts and budgets. Vite builds the browser app. A self-hosted
workerd Worker serves the build and the [HTTP API](src/api.ts). D1 stores
planner records and R2 stores original files, both backed by Versity.
The `/api/mcp` endpoint requires a client that supports the stateless
MCP `2026-07-28` protocol.

## Local development

Install Bun 1.5+, Node 24, Git, Docker, kind and kubectl. Start Docker, then run:

```sh
bun install --frozen-lockfile
bun run dev
```

Open [Life Planner](http://127.0.0.1:3000/) or the
[API reference](http://127.0.0.1:3000/api/docs). The command builds the app,
deploys to kind, checks readiness and exits. Run it again after edits. The
cluster and data persist between deployments. **`bun run destroy` deletes
the local cluster and its data.**

- `bun run deploy:plan` previews local changes.
- `bun run build` checks types and builds the client.
- `bun run test` runs backend tests with SQLite and Effect UI tests.
- `bun run dev:fixture` creates `tmp/apple-health-fixture.zip` for
  **Search or create → New workout → Import Apple Health**.

Use **Cmd/Ctrl+K** to search actions, pages, tasks, projects and notes. Outside
text fields and dialogs, press **T** for a task, **N** for a note, **P** for a
project, **H** for a habit, **W** for a workout or **B** for a time block.

In a description, type **@** at the start of a line or after a space to search
for a task, project or note. Escape keeps the literal **@**. You can also use
**Cmd/Ctrl+K** or **Insert reference**. Select text and choose **New task from text** to replace
it with a clickable chip when you save the task. **Cmd/Ctrl+Shift+Enter** uses
the selection or the current paragraph. References open in a new tab.

Upload original files in **Assets**. To import transactions, create an account
in **Search or create → New account**, then choose **Import statement** and preview a PDF
or CSV. CSV files use `date,description,amount` with ISO dates and signed CAD
amounts. Confirm the selected rows to save them.

## Homelab

[Alchemy](alchemy.run.ts) targets the `desktop-02` kubeconfig context and
`life-planner` namespace. [The deploy script](scripts/alchemy.sh) loads a
pinned revision of the unpublished workerd provider. Preserve the deployment
state in `.alchemy/planner` and back up the Versity volume separately.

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
