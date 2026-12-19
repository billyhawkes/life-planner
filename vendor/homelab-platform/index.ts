import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Cnpg from "@krak-stack/registry/providers/cnpg";
import * as Kubectl from "@krak-stack/registry/providers/kubectl";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Output from "alchemy/Output";
import { Stage } from "alchemy/Stage";
import { Effect, Path } from "effect";

const context = "desktop-02";
const sharedPostgres = { name: "postgres-prod", namespace: "postgres-system" };

export const HomeLabLocalStage = Effect.gen(function* () {
  const stage = yield* Stage;
  const { dev } = yield* AlchemyContext;
  // Commands such as destroy must select the same state store as dev.
  const local = stage === "local" || stage.startsWith("dev_");
  if (dev && !local) {
    return yield* Effect.die(
      new Error("Alchemy dev requires the local stage or a stage starting with dev_."),
    );
  }
  return local;
});

export const HomeLabCluster = Effect.gen(function* () {
  const local = yield* HomeLabLocalStage;
  if (!local) {
    return {
      mode: "production" as const,
      cluster: Kubernetes.KubeConfig({ context }),
      context,
      sharedPostgres,
    };
  }

  const { dotAlchemy } = yield* AlchemyContext;
  const path = yield* Path.Path;
  // Keep the kubeconfig path tracked by existing local clusters.
  const kubeconfig = path.join(dotAlchemy, "planner-local.kubeconfig");
  const cluster = yield* Kubernetes.LocalCluster("Cluster", {
    kubeconfig,
    nodeImage: "kindest/node:v1.34.3",
    registryPort: 0,
  });
  const operator = yield* Cnpg.Operator("Operator", {
    cluster,
    namespace: "cnpg-system",
    releaseName: "cloudnative-pg",
    createNamespace: true,
  });
  const flags = { context: cluster.context, kubeconfig };
  const crdsReady = yield* Kubectl.Wait("OperatorCrdsReady", {
    args: [
      "crd",
      "clusters.postgresql.cnpg.io",
      "databaseroles.postgresql.cnpg.io",
      "databases.postgresql.cnpg.io",
    ],
    after: operator.releaseName,
    flags: { ...flags, for: "condition=Established", timeout: "120s" },
    timeout: "3 minutes",
    memo: false,
  });
  const ready = yield* Kubectl.RolloutStatus("OperatorReady", {
    args: [Output.interpolate`deployment/${operator.releaseName}`],
    after: crdsReady.hash,
    flags: { ...flags, namespace: "cnpg-system", timeout: "180s" },
    timeout: "4 minutes",
    memo: false,
  });
  return {
    mode: "local" as const,
    cluster: cluster.connection,
    postgresConnection: Output.map(
      Output.all(cluster.connection, ready.hash),
      ([connection]) => connection,
    ),
    context: cluster.context,
    kubeconfig,
  };
});
