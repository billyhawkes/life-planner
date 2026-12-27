# Deploy Life Planner

[`alchemy.bun.ts`](../alchemy.bun.ts) manages the production app, its `life-planner/postgres`
CloudNativePG cluster, and a private project bucket for Assets and Postgres
backups. The `nixconf` repository manages the shared CloudNativePG operator,
Barman plugin, Keel controller, and Cloudflare tunnel, DNS, and Access policy.

## Prerequisites

- From `nixconf`, provision the CloudNativePG operator and CRDs, Barman plugin,
  and `longhorn-apps` storage class. Barman writes to `backups/postgres/` in the
  existing project bucket and retains archives for 30 days.
- The deploy identity needs permission to manage the database and app resources
  in `life-planner`. While migrating from shared Postgres, it also needs access
  to the existing Life Planner database resources in `postgres-system`.
- Ensure the cluster enforces Kubernetes NetworkPolicy. Only the shared
  `cloudflared` pods in `media` should reach app port 3000. Runner RPC on port
  3443 is restricted to planner pods and is not exposed by the Service.
- Use the Alchemy Cloudflare profile for the production account with R2 and
  account API token permissions. Keep the app behind Cloudflare Access.

## Deploy the app stack

Use the production environment or copy the deployment inputs from
[`.env.example`](../.env.example):

| Variable | Value |
| --- | --- |
| `LIFE_PLANNER_IMAGE` | `ghcr.io/billyhawkes/life-planner:main` for Keel releases, or an image pinned by digest for manual deploys |

Alchemy generates the database password once per stage and reuses it from
state. If the app is still on shared Postgres, follow the
[migration procedure](#migrate-from-shared-postgres) before a full deploy.

```sh
bun run deploy:bun:plan
bun run deploy:bun
```

The Deployment runs two replicas. On a fresh install, wait for the database and
pods to become ready, then configure the shared tunnel route from `nixconf`.
On an existing production release, verify that the plan keeps both replicas
running and does not replace the namespace, database, or bucket. Keep database
schemas and persisted workflows compatible while old and new pods overlap.

Confirm both pods are ready. Sign in at <https://life.billyhawkes.com> and test
an Assets upload and download. The private R2 bucket is retained across stack
removal; abandoned uploads under `scan-staging/` expire. Assets and Barman share
the `planner-assets` Secret with a read/write token scoped to the project bucket.
Barman backs up Postgres, not the original files in R2.

Use only one Alchemy stage per cluster and namespace. Treat Alchemy state like
Kubernetes Secrets and avoid sharing `--detailed` output.

## Migrate from shared Postgres

Migrate only the `life_planner` database. Keep the source database intact until
the cutover is verified. Use a maintenance window for the final dump and restore.

1. Set `LIFE_PLANNER_IMAGE` to the current image. Use a targeted deploy to
   provision the dedicated database and schedule without updating the app:

   ```sh
   bunx --no-install alchemy deploy alchemy.bun.ts --stage production --dry-run \
     --include DedicatedDatabaseConnection --include PostgresDailyBackup
   bunx --no-install alchemy deploy alchemy.bun.ts --stage production \
     --include DedicatedDatabaseConnection --include PostgresDailyBackup
   ```

   Before applying, confirm the plan leaves the Deployment and existing shared
   database resources in place.
2. Wait for the dedicated cluster to be ready and verify that its Barman
   configuration can complete a backup. When ready for cutover, stop both app
   pods and any other clients that write to `life_planner` on the shared cluster:

   ```sh
   kubectl --context desktop-02 -n life-planner scale deployment/life-planner-app --replicas=0
   kubectl --context desktop-02 -n life-planner wait --for=delete pod \
     -l app.kubernetes.io/name=life-planner-app --timeout=120s
   ```

   If no pods match, they are already gone.
3. Dump the shared database from its primary and restore it to the dedicated
   primary. Find the pod names using:

   ```sh
   kubectl --context desktop-02 -n postgres-system get pod \
     -l 'cnpg.io/cluster=postgres-prod,cnpg.io/instanceRole=primary'
   kubectl --context desktop-02 -n life-planner get pod \
     -l 'cnpg.io/cluster=postgres,cnpg.io/instanceRole=primary'
   ```

   Set `source_pod` and `target_pod` to those names. Run the following in a
   shell that stops on error, or run each command only after the previous one succeeds:

   ```sh
   umask 077
   dump=$(mktemp)
   kubectl --context desktop-02 -n postgres-system exec "$source_pod" -c postgres -- \
     pg_dump -U postgres --format=custom --dbname=life_planner > "$dump"
   kubectl --context desktop-02 -n life-planner exec -i "$target_pod" -c postgres -- \
     pg_restore -U postgres --role=life_planner --dbname=life_planner \
       --no-owner --no-privileges --single-transaction --exit-on-error < "$dump"
   ```

   Compare critical row counts on source and target. Keep the dump in secure
   storage until verification is complete; it contains production data.
4. Trigger and verify a Barman backup of the restored database before reopening
   the app:

   ```sh
   kubectl --context desktop-02 -n life-planner create -f - <<'EOF'
   apiVersion: postgresql.cnpg.io/v1
   kind: Backup
   metadata:
     generateName: postgres-migration-
   spec:
     cluster:
       name: postgres
     method: plugin
     pluginConfiguration:
       name: barman-cloud.cloudnative-pg.io
   EOF
   kubectl --context desktop-02 -n life-planner get backups
   ```

   Check that the new backup reaches `completed`.
5. Plan and deploy the app cutover without cleaning up the shared resources:

   ```sh
   bunx --no-install alchemy deploy alchemy.bun.ts --stage production --dry-run \
     --include Planner --include KeelAnnotations
   bunx --no-install alchemy deploy alchemy.bun.ts --stage production \
     --include Planner --include KeelAnnotations
   ```

   Confirm the plan switches the app to `planner-db-dedicated`. Check
   `kubectl --context desktop-02 -n life-planner rollout status deployment/life-planner-app`.
   Verify existing planner data and an Assets download before resuming full
   deploys. A full deploy may remove the legacy Kubernetes objects; the legacy
   CNPG `Database` and `DatabaseRole` use `retain` to preserve the source
   PostgreSQL database and role.

If verification fails before anything writes to the dedicated database, keep
the app stopped while you fix the issue, or restore the previous Deployment
spec that references the retained `planner-db` Secret. After writes reach the
dedicated database, switching back would lose those writes unless you migrate
them back first.

## Enable automatic releases

Install the [shared Keel controller](https://github.com/billyhawkes/nixconf/blob/main/infra/KEEL.md)
from `nixconf` and verify the app's GHCR package allows anonymous pulls. Deploy
the app stack with `LIFE_PLANNER_IMAGE=ghcr.io/billyhawkes/life-planner:main`.
This rolls the app to the current `main` image.

The Alchemy stack applies the Keel annotations after reconciling the
Deployment. It enables polling for `:main` and disables updates for
digest-pinned releases. This step requires `kubectl` and permission to patch
the Deployment. Include `KeelAnnotations` if you're doing a filtered deploy
that changes release mode.

After the Container image workflow publishes a new `main` image, Keel triggers
a rolling update without another Alchemy deploy. Check Keel's logs, the rollout
status, and both pods' image IDs to confirm the new image is running:

```sh
kubectl --context desktop-02 -n keel logs deployment/keel
kubectl --context desktop-02 -n life-planner rollout status deployment/life-planner-app
kubectl --context desktop-02 -n life-planner get pods \
  -l app.kubernetes.io/name=life-planner-app \
  -o 'custom-columns=NAME:.metadata.name,IMAGE_ID:.status.containerStatuses[0].imageID'
```

## Restart after changing credentials

The pods read their database connection Secret and `planner-assets` at startup. After
updating credentials, wait for CNPG to reconcile any password change, then restart
the pods:

```sh
kubectl --context desktop-02 -n life-planner rollout restart deployment/life-planner-app
kubectl --context desktop-02 -n life-planner rollout status deployment/life-planner-app
```

Use your configured context if it differs. Keep previous R2 credentials valid
until rollout finishes where possible. Schedule Postgres password rotation during
a maintenance window because pods with the old password can fail to reconnect.

## Roll back a release

If automatic releases are enabled, turn them off before redeploying:

```sh
kubectl --context desktop-02 -n life-planner annotate deployment/life-planner-app \
  --overwrite keel.sh/policy=none
```

Redeploy a previous image digest from the Container image workflow that
supports the networked workflow runner and the current schema. Do not destroy
the stack to roll back. To resume automatic releases once `main` is safe,
deploy the `:main` image again.
