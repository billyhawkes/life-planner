import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Workerd from "@alchemy.run/workerd";
import { DeploymentPool, VersityBucket } from "@alchemy.run/workerd/Kubernetes";
import * as Alchemy from "alchemy";
import { Effect, FileSystem, Layer } from "effect";

const localPort = 30691;
const kind = Kubernetes.LocalCluster("PreviewCluster", {
  name: "life-planner-preview",
  nodeImage: "kindest/node:v1.35.0",
  kubeconfig: ".alchemy/preview.yaml",
  registryPort: 0,
  nodes: [{
    role: "control-plane",
    extraPortMappings: [{ containerPort: localPort, hostPort: localPort, listenAddress: "127.0.0.1" }],
  }],
});

// Same kubeconfig target as nixconf/infra/alchemy.run.ts. The pool builds
// its image on the deploying host and pushes it for the amd64 node to pull.
const homelab = Kubernetes.KubeConfig({
  context: "desktop-02",
  registry: { server: "ghcr.io/billyhawkes" },
});

export default Alchemy.Stack("LifePlannerPreview", {
  providers: Layer.mergeAll(Kubernetes.providers(), Workerd.providers()),
  state: Alchemy.localState(),
}, Effect.gen(function* () {
  const stage = yield* Alchemy.Stage;
  const local = stage === "local" || stage.startsWith("dev_");
  if (!local && stage !== "production") return yield* Effect.die("Unknown planner stage");
  const cluster = local ? kind : homelab;
  const namespace = local ? "default" : "life-planner";
  const name = local ? "planner-preview-nodes" : "life-planner";
  const port = local ? localPort : 3000;
  const url = local ? `http://127.0.0.1:${port}` : "https://life.billyhawkes.com";
  if (!local) {
    const workers = { matchLabels: { "app.kubernetes.io/name": name } };
    yield* Kubernetes.Manifest("PlannerIngress", {
      cluster: homelab,
      manifest: {
        apiVersion: "networking.k8s.io/v1", kind: "NetworkPolicy",
        metadata: { name: "planner-workers", namespace },
        spec: {
          podSelector: { matchExpressions: [
            { key: "app.kubernetes.io/name", operator: "In", values: [name, "lifeplannerstate-store"] },
          ] },
          policyTypes: ["Ingress"],
          ingress: [
            { from: [{ podSelector: workers }], ports: [{ port: 7000 }, { port: 9000 }] },
            { from: [{
              namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "media" } },
              podSelector: { matchLabels: { app: "cloudflared" } },
            }], ports: [{ port }] },
          ],
        },
      },
    });
  }
  const pool = DeploymentPool("Nodes", {
    cluster, namespace, name,
    hostname: "127.0.0.1",
    serviceType: local ? "NodePort" : "ClusterIP",
    // MCP holds sessions in memory, so requests must reach the same instance.
    replicas: 1,
    resources: { requests: { cpu: "100m", memory: "64Mi" }, limits: { cpu: "1", memory: "512Mi" } },
  }).pipe(Layer.provide(VersityBucket("LifePlannerState", {
    cluster, namespace, storage: local ? "2Gi" : "10Gi",
  })));
  const fs = yield* FileSystem.FileSystem;
  yield* Workerd.Worker("PlannerApi", {
    main: "./src/server.ts",
    port,
    build: { input: { tsconfig: "./tsconfig.json" } },
    assets: { directory: "dist/client", htmlHandling: "none" },
    env: {
      SITE_URL: url,
      // Serve the SPA only at registered routes so unknown URLs still return 404.
      PAGE: yield* fs.readFileString("dist/client/index.html").pipe(Effect.orDie),
      MERCHANTS: yield* fs.readFileString("src/services/budgets/merchants.csv").pipe(Effect.orDie),
      // Preserve the original D1 and R2 resource IDs across upgrades.
      DB: yield* Workerd.D1.Database("Notes", { migrations: "src/db/migrations" }),
      FILES: yield* Workerd.R2.Bucket("NoteExports"),
    },
  }).pipe(Effect.provide(pool));
  return { service: `${name}-workers.${namespace}.svc.cluster.local:${port}`, url };
}));
