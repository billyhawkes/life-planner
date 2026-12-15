# Deploy Life Planner from this repository

[`alchemy.run.ts`](../alchemy.run.ts) owns the app namespace, database and role,
Bun app, Cloudflare ingress, and private R2 storage for Assets. The shared
CloudNativePG cluster and Barman backups stay in `nixconf`. The `Database` and
`DatabaseRole` resources live alongside `postgres-prod` in `postgres-system`;
the `planner-db` connection Secret lives in `life-planner`. The app manages its
own table migrations. When active, the native `Kubernetes.Deployment`
runs two Bun pods. Each serves web requests and hosts an Effect Cluster runner.
The runners talk directly over pod IPs and use shared Postgres for shard
ownership and durable jobs, so both can run during a rolling update.

## Before the first deploy

- Install the shared `postgres-prod` cluster and CloudNativePG CRDs through
  `nixconf`. The deploy identity needs permission to apply `Database`,
  `DatabaseRole`, and the role Secret in `postgres-system`, and to apply the
  `life-planner` namespace. Use direct Postgres or session pooling; Effect
  Cluster uses session-level advisory locks.
- The cluster network plugin must enforce Kubernetes NetworkPolicy. This stack
  allows web traffic from `cloudflared` on port 3000 and unauthenticated runner
  RPC only between planner pods on port 3443. The Service exposes only port
  3000. Check that no other policy grants wider access to the RPC port.
- Use an Alchemy Cloudflare profile for the correct account with permissions
  for Tunnel, DNS, Access, R2, and account API token creation. The Cloudflare
  zone and Zero Trust team must already exist. Make sure at least one login
  method is enabled for the allowed email.
- Use a **new hostname** in your zone for the first deploy. The old
  `life.billyhawkes.com` hostname and ingress stay untouched. Both deployments
  point at the same database, so only one may be active.
- Pin both images by digest. The Container image workflow prints
  `LIFE_PLANNER_IMAGE` on publish. Use a planner image built with the networked
  workflow runner and a `cloudflared` image for the cluster's architecture.

Copy the deployment inputs from [`.env.example`](../.env.example) into `.env`
or export them in your shell:

| Variable                    | Example or default                                            |
| --------------------------- | ------------------------------------------------------------- |
| `LIFE_PLANNER_HOSTNAME`     | `life-next.example.com`                                       |
| `LIFE_PLANNER_ACCESS_EMAIL` | Your allowed Cloudflare Access login email                    |
| `CLOUDFLARE_ACCESS_TEAM`    | Team name, without `.cloudflareaccess.com`                    |
| `LIFE_PLANNER_IMAGE`        | `ghcr.io/billyhawkes/life-planner@sha256:<digest>`            |
| `CLOUDFLARED_IMAGE`         | `docker.io/cloudflare/cloudflared@sha256:<digest>`            |
| `LIFE_PLANNER_DB_PASSWORD`  | Existing `life_planner` password for a handoff; otherwise generate once and store securely |
| `LIFE_PLANNER_KUBE_CONTEXT` | Defaults to `desktop-02`                                      |
| `LIFE_PLANNER_ACTIVE`       | Defaults to `false` (zero replicas; `true` runs two)          |

```sh
bun run deploy:plan
bun run deploy
```

This stack uses Cloudflare-backed Alchemy state and a fixed Kubernetes
namespace (`life-planner`). Don't run another stage of this stack against
the same cluster and namespace. Avoid `--detailed` when sharing output: planned
Kubernetes Secrets may contain sensitive values. Treat state access like access
to Kubernetes Secrets.

## Hand off the existing deployment

1. Verify the shared Barman backups and WAL archiving. Before applying the
   `nixconf` database cleanup, load `LIFE_PLANNER_DB_PASSWORD` from the existing
   `postgres-system/life-planner-role` Secret's `password` key using a trusted
   terminal or secret manager. Do not rotate it during handoff or print it to
   logs. Keep a secure rollback copy of the old `shared-postgres` URI.
2. Deploy this stack with `LIFE_PLANNER_ACTIVE=false` and verify Access at the
   new hostname. The `Database` resource should reconcile against the existing
   `life_planner` database. The `DatabaseRole` may report a conflict until the
   inline role is removed from `nixconf`; the inline definition takes
   precedence during this overlap. Before scaling the old deployment down,
   record the namespace retention change in the legacy stack's state. Preview
   that change separately; it must not replace the namespace or workload.
3. Rehearse the `nixconf` database plan before applying it to production. It
   must update `postgres-prod` in place, never replace it or its volumes.
   Removing the app-specific bootstrap settings makes CNPG default to an `app`
   database and login; on an already-initialized cluster, make sure that
   generic database and role exist before the switch so CNPG's credential
   reconciliation and default monitoring can use them. Do not re-bootstrap the
   cluster to create them.
4. Pause any automation that could restart the legacy `deployment/life-planner`,
   scale it to zero, and wait for its pods to exit. Apply the database cleanup
   from `nixconf` to remove the old inline role, bootstrap settings, and
   Secrets. Wait for `DatabaseRole` and `Database` named `life-planner-app` in
   `postgres-system` to report `status.applied: true` for their current
   generation. Confirm `postgres-prod` is healthy and the existing
   `life_planner` database is reachable with the new connection Secret.
5. Deploy with `LIFE_PLANNER_ACTIVE=true`. Wait for both replicas of
   `deployment/life-planner-app` to become ready and check that existing
   planner records are present. No database copy is needed.
6. Sign in through Access and open **Assets**. Upload, download, and delete a
   disposable PDF in the browser. There is no separate Assets login, so don't
   expose the planner origin directly. The private Assets bucket is retained;
   only abandoned uploads under `scan-staging/` expire. Barman does not back up
   these original files.
   If the legacy app already uses Assets, arrange an object-storage handoff
   before enabling this stack against the shared catalog.
7. Retire the legacy workload and ingress separately. Moving the old hostname
   requires a separate handoff of DNS, Access, and the old tunnel rule. Before
   retiring the legacy stack, verify it will retain `life-planner`; deleting
   that namespace would remove the new workload too.

For a fresh install with no legacy app, skip the handoff: deploy the generic
`nixconf` database stack first, then deploy Life Planner inactive. Wait for the
role and database resources to reconcile before activating it.

Subsequent releases use a new `LIFE_PLANNER_IMAGE` digest and `bun run deploy`.
Keep database schemas and persisted workflow definitions compatible while old
and new pods overlap. In staging, confirm both pods are ready, then delete one
while an upload is processing and verify the remaining runner finishes the
job without publishing a duplicate.

### Restart after changing credentials

Planner pods read `planner-db` and `planner-assets` into environment variables
at startup. Updating those Secrets does not restart existing pods. For an active
deployment, wait for a new database password to reconcile in CNPG (if changed),
then restart the pods and check the rollout:

```sh
kubectl --context desktop-02 -n life-planner rollout restart deployment/life-planner-app
kubectl --context desktop-02 -n life-planner rollout status deployment/life-planner-app
```

Use your configured Kubernetes context if it differs. Keep any previous R2
credentials valid until the rollout finishes where possible. A password change
for the same Postgres role can interrupt reconnects from pods with the old
password, so schedule that change in a maintenance window.

### Rollback

Keel is not used by this stack. To roll back application code, deploy a
previous digest that supports the networked runner and is compatible with the
current schema and workflows. To switch back to the legacy deployment,
deactivate the new app and wait for both pods to exit, then restore the legacy
`shared-postgres` Secret if it was removed before starting the old workload.
Don't use stack destruction as a rollback.
