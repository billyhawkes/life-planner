import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Workerd from "@alchemy.run/workerd";
import * as WorkerdKubernetes from "@alchemy.run/workerd/Kubernetes";
import { bindWorkerBindings } from "@alchemy.run/workerd/WorkerBindings";
import * as K8s from "@krak-stack/registry/providers/kubernetes";
import * as Alchemy from "alchemy";
import { Effect, FileSystem, Layer } from "effect";
import { hostname, namespace as productionNamespace, port, service } from "./infra/production";
import { buildWebsite } from "./infra/website";
import { worker } from "./infra/worker";

const nodePort = 30691;
const kind = Kubernetes.LocalCluster("PreviewCluster", {
  name: "life-planner-preview",
  nodeImage: "kindest/node:v1.35.0",
  kubeconfig: ".alchemy/preview.yaml",
  registryPort: 0,
  nodes: [
    {
      role: "control-plane",
      extraPortMappings: [
        { containerPort: nodePort, hostPort: port, listenAddress: "127.0.0.1" },
      ],
    },
  ],
});

// Same kubeconfig target as nixconf/infra/alchemy.run.ts. The pool builds
// its image on the deploying host and pushes it for the amd64 node to pull.
const homelab = Kubernetes.KubeConfig({
  context: "desktop-02",
  registry: { server: "ghcr.io/billyhawkes" },
});

export default Alchemy.Stack(
  "LifePlannerPreview",
  {
    providers: Layer.mergeAll(Kubernetes.providers(), Workerd.providers()),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const local = stage === "local" || stage.startsWith("dev_");
    if (!local && stage !== "production")
      return yield* Effect.die("Unknown planner stage");
    const namespace = local ? "default" : productionNamespace;
    const name = local ? "planner-preview-nodes" : productionNamespace;
    const production = local ? undefined : yield* K8s.Namespace("PlannerNamespace", {
      cluster: homelab,
      metadata: { name: namespace },
    }).pipe(Alchemy.RemovalPolicy.retain(true));
    const cluster = production ? Effect.succeed(production.connection) : kind;
    const url = local
      ? `http://127.0.0.1:${port}`
      : `https://${hostname}`;
    const selector = { "app.kubernetes.io/name": name };
    if (!production) {
      yield* K8s.Service("PreviewIngress", {
        cluster: yield* kind,
        metadata: { name: "planner-preview", namespace },
        spec: { type: "NodePort", selector, ports: [{ port, nodePort }] },
      });
    } else {
      yield* K8s.NetworkPolicy("PlannerIngress", {
        cluster: production.connection,
        metadata: { name: "planner-workers", namespace },
        spec: {
          podSelector: {
            matchExpressions: [
              {
                key: "app.kubernetes.io/name",
                operator: "In",
                values: [name, "lifeplannerstate-store"],
              },
            ],
          },
          policyTypes: ["Ingress"],
          ingress: [
            {
              from: [{ podSelector: { matchLabels: selector } }],
              ports: [{ port: 7000 }, { port: 9000 }],
            },
            {
              from: [
                {
                  namespaceSelector: {
                    matchLabels: { "kubernetes.io/metadata.name": "media" },
                  },
                  podSelector: { matchLabels: { app: "cloudflared" } },
                },
              ],
              ports: [{ port }],
            },
          ],
        },
      });
    }

    // Pre-provision the StatefulSet's first claim so the default local-path
    // class cannot take ownership of production state.
    const volume = !production ? undefined : yield* K8s.PersistentVolumeClaim("PlannerStateVolume", {
      cluster: production.connection,
      metadata: {
        name: "data-lifeplannerstate-store-0",
        namespace,
        labels: {
          "app.kubernetes.io/name": "lifeplannerstate-store",
          "recurring-job.longhorn.io/source": "enabled",
          "recurring-job-group.longhorn.io/app-config": "enabled",
        },
      },
      spec: {
        accessModes: ["ReadWriteOnce"],
        storageClassName: "longhorn-apps",
        resources: { requests: { storage: "20Gi" } },
      },
    }).pipe(Alchemy.RemovalPolicy.retain(true));

    const pool = WorkerdKubernetes.DeploymentPool("Nodes", {
      cluster,
      namespace,
      name,
      hostname: "127.0.0.1",
      serviceType: "ClusterIP",
      replicas: 2,
      resources: {
        requests: { cpu: "100m", memory: "64Mi" },
        limits: { cpu: "1", memory: "512Mi" },
      },
    }).pipe(
      Layer.provide(
        WorkerdKubernetes.VersityBucket("LifePlannerState", {
          cluster: volume ? Effect.succeed(volume.connection) : cluster,
          namespace,
          storage: local ? "2Gi" : "20Gi",
        }),
      ),
    );

    const fs = yield* FileSystem.FileSystem;
    const website = yield* buildWebsite;
    const nodes = yield* Workerd.PoolHost.pipe(Effect.provide(pool));
    yield* Workerd.Worker("PlannerApi", {
      main: "./infra/worker.ts",
      ...website,
      port,
      env: {
        SITE_URL: url,
        MERCHANTS: yield* fs
          .readFileString("src/services/budgets/merchants.csv")
          .pipe(Effect.orDie),
        DB: yield* Workerd.D1.Database("PlannerDatabase", {
          migrations: "src/db/migrations",
        }),
        FILES: yield* Workerd.R2.Bucket("PlannerFiles"),
      },
    }, Effect.gen(function* () {
      const self = yield* Workerd.Worker;
      yield* self.registerPool(nodes.host);
      yield* bindWorkerBindings(self, self.Props.bindings);
      return yield* worker;
    }));

    return {
      service: local ? `${name}-workers.${namespace}.svc.cluster.local:${port}` : service,
      url,
    };
  }),
);
