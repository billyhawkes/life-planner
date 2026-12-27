import * as K from "@alchemy.run/kubernetes";
import * as Workerd from "@alchemy.run/workerd";
import * as WK from "@alchemy.run/workerd/Kubernetes";
import * as Alchemy from "alchemy";
import { Effect, FileSystem, Layer, Redacted } from "effect";

const cluster = K.LocalCluster("Kind", {
  name: "planner-workerd-lab",
  kubeconfig: ".alchemy/kind.yaml",
  registryPort: 0,
  nodeImage: "kindest/node:v1.35.0",
  nodes: [{
    role: "control-plane",
    extraPortMappings: [30688, 30689].map(containerPort => ({
      containerPort, hostPort: containerPort, listenAddress: "127.0.0.1",
    })),
  }],
});

const resources = {
  requests: { cpu: "100m", memory: "64Mi" },
  limits: { cpu: "1", memory: "768Mi" },
};
const pool = WK.DeploymentPool("PlannerNodes", {
  cluster, replicas: 1, serviceType: "NodePort", resources,
  hostname: "127.0.0.1",
}).pipe(Layer.provide(WK.VersityBucket("PlannerState", { cluster })));

export default Alchemy.Stack("PlannerLab", {
  providers: Layer.mergeAll(K.providers(), Workerd.providers()),
  state: Alchemy.localState(),
}, Effect.gen(function* () {
  const target = yield* cluster;
  if (process.env.PLANNER_LAB_BOOTSTRAP === "1") return { cluster: target.name };
  const fs = yield* FileSystem.FileSystem;
  const PAGE = yield* fs.readFileString("../../../tmp/workerd-tools/page.html").pipe(Effect.orDie);
  const DB = yield* Workerd.D1.Database("PlannerNotes", { migrations: "./migrations" });
  const postgres = process.env.PLANNER_LAB_PG === "1";
  const PG = Redacted.make("postgres://postgres:planner-lab-only@planner-pg:5432/postgres");
  const worker = yield* Workerd.Worker("PlannerApi", {
    main: `../../../tmp/workerd-tools/${postgres ? "postgres" : "worker"}.mjs`,
    port: 30688,
    // Measure the HTTP handlers without putting an asset router in front.
    ...(process.env.PLANNER_LAB_ASSETS === "1"
      ? { assets: { directory: "../../../dist/client", htmlHandling: "none" as const } }
      : {}),
    env: { PAGE, DB },
  }).pipe(Effect.provide(pool));
  // A plain module needs an explicit Hyperdrive binding for private TCP.
  if (postgres) yield* worker.bind`PG`({
    env: { PG_PASSWORD: Redacted.make("planner-lab-only") },
    bindings: [{
      type: "hyperdrive", name: "PG", host: "planner-pg", port: 5432,
      database: "postgres", user: "postgres", scheme: "postgres", passwordBinding: "PG_PASSWORD",
    }],
  });
  // Disposable Postgres on the private kind network, no external Service.
  const pg = yield* K.Deployment("Database", {
    cluster: target, name: "planner-pg", image: "postgres:18-alpine",
    port: 5432, serviceType: "ClusterIP",
    env: { POSTGRES_PASSWORD: Redacted.make("planner-lab-only") },
  });
  const bun = yield* K.Deployment("Bun", {
    cluster: pg.connection, name: "planner-bun", image: "life-planner:workerd-baseline",
    port: 3000, serviceType: "ClusterIP", replicas: 1, resources,
    podTemplate: {
      spec: {
        initContainers: [{
          name: "postgres-ready", image: "postgres:18-alpine",
          command: ["sh", "-c", "until pg_isready -h planner-pg -U postgres; do sleep 1; done"],
        }],
      },
    },
    env: {
      DATABASE_URL: PG,
      WORKFLOW_RUNNER_HOST: { valueFrom: { fieldRef: { fieldPath: "status.podIP" } } },
      WORKFLOW_RUNNER_PORT: "3443",
    },
  });
  yield* K.Manifest("BunPort", {
    cluster: target,
    manifest: {
      apiVersion: "v1", kind: "Service", metadata: { name: "bun-http", namespace: "default" },
      spec: {
        type: "NodePort", selector: { "app.kubernetes.io/name": bun.deploymentName },
        ports: [{ port: 3000, targetPort: 3000, nodePort: 30689 }],
      },
    },
  });
  return { worker: worker.url, bun: bun.serviceName };
}));
