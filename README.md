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
  **Create → Workout → Import Apple Health**.

Upload original files in **Assets**. To import transactions, create an account
in **Create → Budgets → Account**, then choose **Statement** and preview a PDF
or CSV. CSV files use `date,description,amount` with ISO dates and signed CAD
amounts. Confirm the selected rows to save them.

## Homelab

[Alchemy](alchemy.run.ts) targets the `desktop-02` kubeconfig context and
`life-planner` namespace. [The deploy script](scripts/alchemy.sh) loads a
pinned revision of the unpublished workerd provider. Preserve the deployment
state in `.alchemy/planner` and back up the Versity volume separately.

`bun run deploy:production:plan` previews the homelab deployment.
`bun run deploy:production` applies it and requires registry push access to
`ghcr.io/billyhawkes`. The cluster needs pull access. The new service is
`life-planner-workers.life-planner.svc.cluster.local:3000`. Deployment does
not copy existing production data or switch the nixconf tunnel. Verify the
data and keep the origin behind Cloudflare Access before directing traffic
to the service. The app has no separate login.
