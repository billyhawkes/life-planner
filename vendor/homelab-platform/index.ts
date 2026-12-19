import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Cnpg from "@krak-stack/registry/providers/cnpg";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Command from "alchemy/Command";
import * as Output from "alchemy/Output";
import { Stage } from "alchemy/Stage";
import { Config, Effect, Path } from "effect";

const kubernetes = { context: "desktop-02" };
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

export const HomeLabCluster = Effect.fnUntraced(function* ({
  productionContext = kubernetes.context,
  kubeconfigName = "platform-local.kubeconfig",
}: {
  productionContext?: string | Config.Config<string>;
  kubeconfigName?: string;
} = {}) {
  const local = yield* HomeLabLocalStage;
  if (!local) {
    const context = typeof productionContext === "string"
      ? productionContext
      : yield* productionContext.pipe(Config.withDefault(kubernetes.context));
    return {
      mode: "production" as const,
      cluster: Kubernetes.KubeConfig({ context }),
      context,
      sharedPostgres,
    };
  }

  const { dotAlchemy } = yield* AlchemyContext;
  const path = yield* Path.Path;
  const kubeconfig = path.join(dotAlchemy, kubeconfigName);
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
  const kubectl = 'kubectl --kubeconfig "$LOCAL_KUBECONFIG" --context "$LOCAL_CONTEXT"';
  const ready = yield* Command.Exec("OperatorReady", {
    command: [
      `${kubectl} wait --for=condition=Established --timeout=120s crd clusters.postgresql.cnpg.io databaseroles.postgresql.cnpg.io databases.postgresql.cnpg.io`,
      `${kubectl} -n cnpg-system rollout status "deployment/$OPERATOR_RELEASE" --timeout=180s`,
    ].join(" && "),
    shell: true,
    timeout: "6 minutes",
    memo: false,
    env: {
      LOCAL_KUBECONFIG: kubeconfig,
      LOCAL_CONTEXT: cluster.context,
      OPERATOR_RELEASE: operator.releaseName,
    },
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
