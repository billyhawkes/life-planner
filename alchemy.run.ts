import { createHash } from "node:crypto";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Kubernetes from "@alchemy.run/kubernetes";
import { HomeLabCluster, HomeLabLocalStage } from "@billyhawkes/homelab-platform";
import * as Cnpg from "@krak-stack/registry/providers/cnpg";
import * as Alchemy from "alchemy";
import * as Command from "alchemy/Command";
import type { Input } from "alchemy/Input";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Redacted, Schema } from "effect";

const namespace = "life-planner";
const name = "life-planner-app";
const databaseName = "life_planner";
const localPostgres = { name: "postgres-local", namespace: "postgres-system" };
const localPassword = Redacted.make("life-planner-local");
const siteUrl = "https://life.billyhawkes.com";
const port = 3000;
const runnerPort = 3443;
const day = 24 * 60 * 60;
const releaseImage = "ghcr.io/billyhawkes/life-planner:main";
const pinnedImage = Schema.String.check(
  Schema.isPattern(/^[\w./:-]+@sha256:[0-9a-f]{64}$/),
).annotate({ identifier: "PinnedContainerImage" });
const deploymentConfig = Config.all({
  image: Config.schema(
    Schema.Union([Schema.Literal(releaseImage), pinnedImage]),
    "LIFE_PLANNER_IMAGE",
  ),
  active: Config.Boolean("LIFE_PLANNER_ACTIVE").pipe(Config.withDefault(false)),
});

const databaseUrl = (host: string, port: number, password: Redacted.Redacted<string>) =>
  Redacted.make(
    `postgresql://${databaseName}:${encodeURIComponent(Redacted.value(password))}@${host}:${port}/${databaseName}`,
  );

type LocalTarget = Extract<Effect.Success<typeof HomeLabCluster>, { mode: "local" }>;

const forwardLocalPostgres = ({
  target,
  roleName,
  databaseName,
  port,
}: {
  target: LocalTarget;
  roleName: Input<string>;
  databaseName: Input<string>;
  port: number;
}) => {
  const kubectl = 'kubectl --kubeconfig "$LOCAL_KUBECONFIG" --context "$LOCAL_CONTEXT" -n "$POSTGRES_NAMESPACE"';
  // Open the port only after CNPG has reconciled the database and its owner.
  return Command.Dev("PostgresPortForward", {
    command: [
      `${kubectl} wait --for=condition=Ready --timeout=300s "cluster/$POSTGRES_CLUSTER"`,
      `${kubectl} wait --for=jsonpath='{.status.applied}'=true --timeout=120s "databaserole/$POSTGRES_ROLE" "database/$POSTGRES_DATABASE"`,
      `exec ${kubectl} port-forward --address 127.0.0.1 --pod-running-timeout=30s "service/$POSTGRES_CLUSTER-rw" "$POSTGRES_PORT:5432"`,
    ].join(" && "),
    shell: true,
    port,
    env: {
      LOCAL_KUBECONFIG: target.kubeconfig,
      LOCAL_CONTEXT: target.context,
      POSTGRES_NAMESPACE: localPostgres.namespace,
      POSTGRES_CLUSTER: localPostgres.name,
      POSTGRES_ROLE: roleName,
      POSTGRES_DATABASE: databaseName,
      POSTGRES_PORT: String(port),
    },
  });
};

const probe = (path: string, settings: Record<string, number>) => ({
  httpGet: { path: `/api/health/${path}`, port },
  ...settings,
});

export default Alchemy.Stack(
  "LifePlannerApp",
  {
    // Cloudflare credentials resolve on first use, so dev can register the same providers.
    providers: Layer.mergeAll(Kubernetes.providers(), Cloudflare.providers()),
    // Destroy selects the state store without running the stack body.
    state: Layer.unwrap(Effect.map(
      HomeLabLocalStage,
      (local) => local ? Alchemy.localState() : Cloudflare.state(),
    )),
  },
  Effect.gen(function* () {
    // HomeLabCluster supplies kind with the CNPG operator in dev, or the production kubeconfig.
    const target = yield* HomeLabCluster;
    const cluster = target.cluster;
    const local = target.mode === "local";
    const postgres = local ? localPostgres : target.sharedPostgres;
    const password = local ? localPassword : yield* Config.Redacted("LIFE_PLANNER_DB_PASSWORD");

    // The app provisions a Postgres instance locally and uses the shared instance in production.
    const postgresConnection = yield* Effect.gen(function* () {
      if (target.mode === "production") return target.cluster;
      const postgresNamespace = yield* Kubernetes.Manifest("PostgresNamespace", {
        cluster: target.cluster,
        manifest: {
          apiVersion: "v1",
          kind: "Namespace",
          metadata: { name: postgres.namespace },
        },
      });
      const instance = yield* Cnpg.Cluster("Postgres", {
        cluster: target.postgresConnection,
        metadata: { name: postgres.name, namespace: postgresNamespace.name },
        spec: { instances: 1, storage: { size: "1Gi" } },
      });
      return instance.connection;
    });

    const metadata = { name, namespace: postgres.namespace };
    const roleSecret = yield* Kubernetes.Manifest("DatabaseRoleSecret", {
      cluster: postgresConnection,
      manifest: {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "planner-db-role", namespace: postgres.namespace },
        type: "kubernetes.io/basic-auth",
        stringData: { username: databaseName, password },
      },
    });
    const role = yield* Cnpg.DatabaseRole("DatabaseRole", {
      cluster: postgresConnection,
      metadata,
      spec: {
        cluster: { name: postgres.name },
        name: databaseName,
        login: true,
        passwordSecret: { name: roleSecret.name },
        databaseRoleReclaimPolicy: "retain",
      },
    });
    const database = yield* Cnpg.Database("Database", {
      cluster: postgresConnection,
      metadata,
      spec: {
        cluster: { name: postgres.name },
        name: databaseName,
        // Wait for the role resource while using its SQL name as the owner.
        owner: Output.map(role.name, () => databaseName),
        databaseReclaimPolicy: "retain",
      },
    });

    if (target.mode === "local") {
      const { appPort, databasePort } = yield* Config.all({
        appPort: Config.Port("LIFE_PLANNER_LOCAL_PORT").pipe(Config.withDefault(port)),
        databasePort: Config.Port("LIFE_PLANNER_LOCAL_DB_PORT").pipe(Config.withDefault(55432)),
      });
      const forward = yield* forwardLocalPostgres({
        target,
        roleName: role.name,
        databaseName: database.name,
        port: databasePort,
      });
      const app = yield* Command.Dev("Planner", {
        command: "bun run dev:vite --host 127.0.0.1 --bypass-lock",
        port: appPort,
        env: {
          DATABASE_URL: Output.map(forward.url, () =>
            databaseUrl("127.0.0.1", databasePort, password)),
          SITE_URL: `http://localhost:${appPort}`,
          ASSETS_ENABLED: "false",
        },
      });
      return { url: app.url, context: target.context, kubeconfig: target.kubeconfig };
    }

    // The local branch returns before reading production deployment settings or Cloudflare credentials.
    const { image, active } = yield* deploymentConfig;
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;

    const appNamespace = yield* Kubernetes.Manifest("Namespace", {
      cluster,
      manifest: {
        apiVersion: "v1",
        kind: "Namespace",
        metadata: { name: namespace },
      },
    }).pipe(Alchemy.RemovalPolicy.retain(true));
    const dbSecret = yield* Kubernetes.Manifest("DatabaseConnection", {
      cluster: database.connection,
      manifest: {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "planner-db", namespace: appNamespace.name },
        stringData: {
          uri: databaseUrl(
            `${postgres.name}-rw.${postgres.namespace}.svc.cluster.local`,
            5432,
            password,
          ),
        },
      },
    });

    const assets = yield* Cloudflare.R2.Bucket("Assets", {
      publicAccess: false,
      forceDestroy: false,
      cors: [
        {
          allowedOrigins: [siteUrl],
          allowedMethods: ["PUT", "GET", "HEAD"],
          allowedHeaders: ["content-type", "range"],
        },
      ],
      lifecycleRules: [
        {
          id: "expire-staging",
          prefix: "scan-staging/",
          deleteObjectsTransition: {
            condition: { type: "Age", maxAge: 7 * day },
          },
        },
      ],
    }).pipe(Alchemy.RemovalPolicy.retain(true));
    const token = yield* Cloudflare.ApiToken.AccountApiToken("AssetsToken", {
      policies: [
        {
          effect: "allow",
          permissionGroups: [
            "Workers R2 Storage Bucket Item Read",
            "Workers R2 Storage Bucket Item Write",
          ],
          resources: Output.map(assets.bucketName, (bucketName) => ({
            [`com.cloudflare.edge.r2.bucket.${accountId}_default_${bucketName}`]:
              "*",
          })),
        },
      ],
    });
    const appSecrets = yield* Kubernetes.Manifest("AssetsSecret", {
      cluster: appNamespace.connection,
      manifest: {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "planner-assets", namespace },
        stringData: {
          AWS_ACCESS_KEY_ID: token.tokenId,
          // R2's S3 secret is the SHA-256 hex digest of the API token.
          AWS_SECRET_ACCESS_KEY: Output.map(token.value, (value) =>
            Redacted.make(
              createHash("sha256").update(Redacted.value(value)).digest("hex"),
            ),
          ),
        },
      },
    });
    const peers = { matchLabels: { "app.kubernetes.io/name": name } };
    const network = yield* Kubernetes.Manifest("PlannerNetwork", {
      cluster: appNamespace.connection,
      manifest: {
        apiVersion: "networking.k8s.io/v1",
        kind: "NetworkPolicy",
        metadata: { name, namespace },
        spec: {
          podSelector: peers,
          policyTypes: ["Ingress"],
          ingress: [
            {
              from: [
                {
                  namespaceSelector: {
                    matchLabels: { "kubernetes.io/metadata.name": "media" },
                  },
                  podSelector: { matchLabels: { app: "cloudflared" } },
                },
              ],
              ports: [{ protocol: "TCP", port }],
            },
            {
              from: [{ podSelector: peers }],
              ports: [{ protocol: "TCP", port: runnerPort }],
            },
          ],
        },
      },
    });
    const planner = yield* Kubernetes.Deployment("Planner", {
      cluster: network.connection,
      name,
      namespace,
      image,
      port,
      replicas: active ? 2 : 0,
      serviceType: "ClusterIP",
      podTemplate: {
        spec: {
          automountServiceAccountToken: false,
          securityContext: { runAsNonRoot: true, runAsUser: 1000, fsGroup: 1000 },
          terminationGracePeriodSeconds: 60,
          volumes: [{ name: "tmp", emptyDir: { sizeLimit: "5Gi" } }],
          // Alchemy replaces the container array rather than merging entries.
          containers: [
            {
              name,
              image,
              imagePullPolicy: image === releaseImage ? "Always" : "IfNotPresent",
              ports: [{ containerPort: port }, { containerPort: runnerPort }],
              envFrom: [{ secretRef: { name: appSecrets.name } }],
              env: [
                { name: "PORT", value: String(port) },
                { name: "SITE_URL", value: siteUrl },
                { name: "ASSETS_ENABLED", value: "true" },
                {
                  name: "AWS_ENDPOINT_URL",
                  value: `https://${accountId}.r2.cloudflarestorage.com`,
                },
                { name: "AWS_REGION", value: "auto" },
                { name: "S3_BUCKET", value: assets.bucketName },
                { name: "WORKFLOW_RUNNER_PORT", value: String(runnerPort) },
                {
                  name: "WORKFLOW_RUNNER_HOST",
                  valueFrom: { fieldRef: { fieldPath: "status.podIP" } },
                },
                {
                  name: "DATABASE_URL",
                  valueFrom: {
                    secretKeyRef: { name: dbSecret.name, key: "uri" },
                  },
                },
              ],
              startupProbe: probe("startup", {
                periodSeconds: 5,
                failureThreshold: 120,
              }),
              readinessProbe: probe("ready", { timeoutSeconds: 3 }),
              livenessProbe: probe("live", { timeoutSeconds: 3 }),
              volumeMounts: [{ name: "tmp", mountPath: "/tmp" }],
              resources: {
                requests: {
                  cpu: "100m",
                  memory: "256Mi",
                  "ephemeral-storage": "3Gi",
                },
                limits: { memory: "2Gi", "ephemeral-storage": "6Gi" },
              },
              securityContext: {
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                capabilities: { drop: ["ALL"] },
              },
            },
          ],
        },
      },
    });

    // Keel follows the main tag; digest-pinned rollbacks stay on the chosen image.
    const keel = image === releaseImage
      ? "keel.sh/policy=force keel.sh/trigger=poll keel.sh/match-tag=true keel.sh/pollSchedule='@every 2m'"
      : "keel.sh/policy=none keel.sh/trigger- keel.sh/match-tag- keel.sh/pollSchedule-";
    yield* Command.Exec("KeelAnnotations", {
      command: `kubectl --context "$PLANNER_CONTEXT" -n ${namespace} annotate "deployment/$PLANNER_DEPLOYMENT" --overwrite ${keel}`,
      shell: true,
      timeout: "30 seconds",
      memo: false,
      env: { PLANNER_CONTEXT: target.context, PLANNER_DEPLOYMENT: planner.deploymentName },
    });

    return {
      url: siteUrl,
      namespace,
      active,
      assetsBucket: assets.bucketName,
    };
  }),
);
