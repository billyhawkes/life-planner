# Home lab platform

`@billyhawkes/homelab-platform` is a vendored TypeScript package for Alchemy.
Life Planner installs it as a local dev dependency through `bun install`.

Register `Kubernetes.providers()` and a command provider in your
`Alchemy.Stack`, then use `yield* HomeLabCluster` inside it. The project owns
its state store. If it uses separate local and production stores, it can use
`HomeLabLocalStage` for that selection so teardown finds the original state.

- **Production:** `target.cluster` connects to the `desktop-02` kubeconfig
  context.
- **Local:** `target.cluster` connects to kind. Use `target.postgresConnection`
  for CNPG resources; it waits for the operator and CRDs. The kind cluster is
  tracked by the calling project's local Alchemy state.

Life Planner declares its own `Cnpg.Cluster`. The platform package supplies the
Kubernetes connection and installs CloudNativePG in local kind clusters.
