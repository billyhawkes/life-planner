import * as Kubernetes from "@alchemy.run/kubernetes";
import * as WorkerdKubernetes from "@alchemy.run/workerd/Kubernetes";
import * as K8s from "@krak-stack/registry/providers/kubernetes";
import { Effect, Layer } from "effect";
import { port } from "./production";

export const name = "planner-preview-nodes";
export const host = `${name}-workers.default.svc.cluster.local`;
export const url = `http://127.0.0.1:${port}`;
export const kubeconfig = ".alchemy/preview.yaml";
const nodePort = 30691;

export const Cluster = Kubernetes.LocalCluster("PreviewCluster", {
  name: "life-planner-preview",
  nodeImage: "kindest/node:v1.35.0",
  kubeconfig,
  registryPort: 0,
  nodes: [{
    role: "control-plane",
    extraPortMappings: [{ containerPort: nodePort, hostPort: port, listenAddress: "127.0.0.1" }],
  }],
});

export const Bucket = WorkerdKubernetes.VersityBucket("LifePlannerState", { cluster: Cluster, storage: "2Gi" });

export const Default = WorkerdKubernetes.DeploymentPool("Nodes", {
  cluster: Cluster,
  name,
  replicas: 3,
}).pipe(Layer.provide(Bucket));

// Publish only the app on localhost. The pool also serves private D1 admin traffic.
export const Ingress = Cluster.pipe(Effect.flatMap((cluster) => K8s.Service("PreviewIngress", {
  cluster,
  metadata: { name: "planner-preview", namespace: "default" },
  spec: { type: "NodePort", selector: { "app.kubernetes.io/name": name }, ports: [{ port, nodePort }] },
})));
