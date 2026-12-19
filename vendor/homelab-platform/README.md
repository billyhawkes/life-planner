# Home lab platform

`@billyhawkes/homelab-platform` is a vendored TypeScript package for Alchemy.
Life Planner installs it as a local dev dependency through `bun install`.

Register `Kubernetes.providers()` and `Command.providers()` in the project
stack, then call `yield* HomeLabCluster()`. The package picks kind for
Alchemy's default `dev_$USER` stage and the explicit `local` stage. Use
`HomeLabLocalStage` to pick the corresponding state store for both dev and
teardown.

- **Production:** `target.cluster` connects to the existing kubeconfig
  context. Pass a context string or an Effect `Config` as `productionContext`
  to override it. `target.sharedPostgres` names the optional shared CNPG cluster.
- **Local:** `target.cluster` connects to kind. Use `target.postgresConnection`
  for CNPG resources; it waits for the operator and CRDs. The kind cluster is
  tracked by the calling project's local Alchemy state.

Projects declare their own `Cnpg.Cluster`, or opt into shared Postgres and
declare only a database and role. The package doesn't read production Alchemy
state or supply credentials.
