import * as K from "@alchemy.run/kubernetes";
import * as WK from "@alchemy.run/workerd/Kubernetes";
import * as ClusterWorkerd from "@alchemy.run/effect-cluster/Workerd";
import { Layer } from "effect";

export const kind = K.LocalCluster("PreviewCluster", {
  name: "life-planner-preview",
  nodeImage: "kindest/node:v1.35.0",
  kubeconfig: ".alchemy/preview.yaml",
  registryPort: 0,
  nodes: [{
    role: "control-plane",
    extraPortMappings: [{ containerPort: 30691, hostPort: 30691, listenAddress: "127.0.0.1" }],
  }],
});

const storage = WK.VersityBucket("LifePlannerState", { cluster: kind, storage: "2Gi" });
export const nodes = WK.DeploymentPool("Nodes", {
  cluster: kind,
  name: "planner-preview-nodes",
  replicas: 2,
  serviceType: "NodePort",
  hostname: "127.0.0.1",
  resources: {
    requests: { cpu: "100m", memory: "64Mi" },
    limits: { cpu: "1", memory: "384Mi" },
  },
}).pipe(Layer.provide(storage));

export const entities = ClusterWorkerd.DurableObjectPool("PlannerEntities").pipe(
  Layer.provide(nodes),
);
