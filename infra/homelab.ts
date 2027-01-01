import * as Kubernetes from "@alchemy.run/kubernetes";
import { DeploymentPool, VersityBucket } from "@alchemy.run/workerd/Kubernetes";
import * as K8s from "@krak-stack/registry/providers/kubernetes";
import { type Input, RemovalPolicy } from "alchemy";
import { Effect, Layer } from "effect";
import { namespace, port } from "./production";

export const context = "desktop-02";
const store = "lifeplannerstate-store";
const storage = "20Gi";

const cluster = Effect.gen(function* () {
  const { connection } = yield* K8s.Namespace("PlannerNamespace", {
    cluster: Kubernetes.KubeConfig({
      context,
      registry: { server: "ghcr.io/billyhawkes" },
    }),
    metadata: { name: namespace },
  }).pipe(RemovalPolicy.retain(true));

  // Workers can reach each other and Versity. Only cloudflared can reach HTTP.
  yield* K8s.NetworkPolicy("PlannerIngress", {
    cluster: connection,
    metadata: { name: "planner-workers", namespace },
    spec: {
      podSelector: {
        matchExpressions: [
          { key: "app.kubernetes.io/name", operator: "In", values: [namespace, store] },
        ],
      },
      policyTypes: ["Ingress"],
      ingress: [
        {
          from: [{ podSelector: { matchLabels: { "app.kubernetes.io/name": namespace } } }],
          ports: [{ port: 7000 }, { port: 9000 }],
        },
        {
          from: [{
            namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "media" } },
            podSelector: { matchLabels: { app: "cloudflared" } },
          }],
          ports: [{ port }],
        },
      ],
    },
  });

  // Create the StatefulSet's claim before Versity can use the default local-path class.
  const volume = yield* K8s.PersistentVolumeClaim("PlannerStateVolume", {
    cluster: connection,
    metadata: {
      name: `data-${store}-0`,
      namespace,
      labels: {
        "app.kubernetes.io/name": store,
        "recurring-job.longhorn.io/source": "enabled",
        "recurring-job-group.longhorn.io/app-config": "enabled",
      },
    },
    spec: {
      accessModes: ["ReadWriteOnce"],
      storageClassName: "longhorn-apps",
      resources: { requests: { storage } },
    },
  }).pipe(RemovalPolicy.retain(true));

  return volume.connection satisfies Input<Kubernetes.Connection>;
});

const bucket = VersityBucket("LifePlannerState", { cluster, namespace, storage });
export const Homelab = DeploymentPool("Nodes", {
  cluster,
  namespace,
  name: namespace,
  replicas: 2,
  resources: {
    requests: { cpu: "100m", memory: "64Mi" },
    limits: { cpu: "1", memory: "512Mi" },
  },
}).pipe(Layer.provide(bucket));
