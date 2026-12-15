import { createHash } from "node:crypto";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Cnpg from "@krak-stack/registry/providers/cnpg";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Redacted, Schema } from "effect";

const namespace = "life-planner";
const postgresNamespace = "postgres-system";
const postgresCluster = "postgres-prod";
const databaseName = "life_planner";
const name = "life-planner-app";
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
  databasePassword: Config.Redacted("LIFE_PLANNER_DB_PASSWORD"),
  context: Config.String("LIFE_PLANNER_KUBE_CONTEXT").pipe(
    Config.withDefault("desktop-02"),
  ),
  active: Config.Boolean("LIFE_PLANNER_ACTIVE").pipe(Config.withDefault(false)),
});

const probe = (path: string, settings: Record<string, number>) => ({
  httpGet: { path: `/api/health/${path}`, port },
  ...settings,
});

export default Alchemy.Stack(
  "LifePlannerApp",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Kubernetes.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const { image, context, active, databasePassword } = yield* deploymentConfig;
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
    const cluster = Kubernetes.KubeConfig({ context });
    const postgres = { name: postgresCluster };
    const databaseMetadata = { name, namespace: postgresNamespace };

    const appNamespace = yield* Kubernetes.Manifest("Namespace", {
      cluster,
      manifest: {
        apiVersion: "v1",
        kind: "Namespace",
        metadata: { name: namespace },
      },
    }).pipe(Alchemy.RemovalPolicy.retain(true));
    const roleSecret = yield* Kubernetes.Manifest("DatabaseRoleSecret", {
      cluster,
      manifest: {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "planner-db-role", namespace: postgresNamespace },
        type: "kubernetes.io/basic-auth",
        stringData: {
          username: databaseName,
          password: databasePassword,
        },
      },
    });
    const role = yield* Cnpg.DatabaseRole("DatabaseRole", {
      cluster,
      metadata: databaseMetadata,
      spec: {
        cluster: postgres,
        name: databaseName,
        login: true,
        passwordSecret: { name: roleSecret.name },
        databaseRoleReclaimPolicy: "retain",
      },
    });
    const database = yield* Cnpg.Database("Database", {
      cluster,
      metadata: databaseMetadata,
      spec: {
        cluster: postgres,
        name: databaseName,
        // PostgreSQL role name differs from the Kubernetes object's name.
        owner: Output.map(role.name, () => databaseName),
        databaseReclaimPolicy: "retain",
      },
    });
    const dbSecret = yield* Kubernetes.Manifest("DatabaseConnection", {
      cluster: database.connection,
      manifest: {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "planner-db", namespace: appNamespace.name },
        stringData: {
          uri: Redacted.make(
            `postgresql://${databaseName}:${encodeURIComponent(Redacted.value(databasePassword))}@${postgresCluster}-rw.${postgresNamespace}.svc.cluster.local:5432/${databaseName}`,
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
    yield* Kubernetes.Deployment("Planner", {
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

    return {
      url: siteUrl,
      namespace,
      active,
      assetsBucket: assets.bucketName,
    };
  }),
);
