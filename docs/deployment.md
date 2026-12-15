# Deploy Life Planner

[`alchemy.run.ts`](../alchemy.run.ts) manages the app, its namespace, the
database and role, and private R2 storage for Assets. The `nixconf` repository
manages the shared Keel controller, CloudNativePG cluster, Barman backups, and
the Cloudflare tunnel, DNS, and Access policy for <https://life.billyhawkes.com>.

## Prerequisites

- Provision `postgres-system/postgres-prod` and the CloudNativePG CRDs from
  `nixconf`. The deploy identity needs permission to manage the `Database`,
  `DatabaseRole`, and role Secret in `postgres-system`, and the app resources in
  `life-planner`. Use direct Postgres or session pooling; the workflow runners
  use session-level advisory locks.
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
| `LIFE_PLANNER_DB_PASSWORD` | Existing `life_planner` role password, supplied securely |
| `LIFE_PLANNER_KUBE_CONTEXT` | Defaults to `desktop-02` |
| `LIFE_PLANNER_ACTIVE` | Set to `true` for production (two replicas); defaults to `false` |

```sh
bun run deploy:plan
bun run deploy
```

On a fresh install, deploy inactive until the CNPG role and database have
reconciled, then activate the app and configure the shared tunnel route from
`nixconf`. On an existing production release, verify that the plan keeps both
replicas running and does not replace the namespace, database, or bucket. Keep
database schemas and persisted workflows compatible while old and new pods
overlap.

Confirm both pods are ready. Sign in at <https://life.billyhawkes.com> and test
an Assets upload and download. The private R2 bucket is retained across stack
removal; abandoned uploads under `scan-staging/` expire. Barman backs up Postgres,
not the original files in R2.

Use only one Alchemy stage per cluster and namespace. Treat Alchemy state like
Kubernetes Secrets and avoid sharing `--detailed` output.

## Enable automatic releases

Install the [shared Keel controller](https://github.com/billyhawkes/nixconf/blob/main/infra/KEEL.md)
from `nixconf` and verify the app's GHCR package allows anonymous pulls. Deploy
the app stack with `LIFE_PLANNER_IMAGE=ghcr.io/billyhawkes/life-planner:main`.
This rolls the app to the current `main` image.

`bun run deploy` applies the Keel polling annotations to the Deployment after
Alchemy finishes. It enables polling for `:main` and disables updates for
digest-pinned releases. This step requires `kubectl` and permission to patch
the Deployment. Custom Alchemy flags other than `--yes` and `--no-input` bypass
this step. If you deploy `:main` directly with Alchemy, apply the annotations
to the Deployment itself, not its pod template:

```sh
kubectl --context desktop-02 -n life-planner annotate deployment/life-planner-app \
  --overwrite \
  keel.sh/policy=force keel.sh/trigger=poll keel.sh/match-tag=true \
  keel.sh/pollSchedule='@every 2m'
```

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

The pods read the `planner-db` and `planner-assets` Secrets at startup. After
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
  --overwrite keel.sh/policy=never
```

Redeploy a previous image digest from the Container image workflow that
supports the networked workflow runner and the current schema. Do not destroy
the stack to roll back. To resume automatic releases once `main` is safe, run
`bun run deploy` with the `:main` image again.
