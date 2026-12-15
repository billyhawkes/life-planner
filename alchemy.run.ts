import { createHash } from "node:crypto";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Redacted, Schema } from "effect";

const namespace = "life-planner";
const postgresNamespace = "postgres-system";
const postgresCluster = "postgres-prod";
const databaseName = "life_planner";
const name = "life-planner-app";
const connectorName = "life-planner-cloudflared";
const port = 3000;
const runnerPort = 3443;
const day = 24 * 60 * 60;
const pinnedImage = Schema.String.check(
  Schema.isPattern(/^[\w./:-]+@sha256:[0-9a-f]{64}$/),
).annotate({ identifier: "PinnedContainerImage" });
const newHostname = Schema.String.check(
  Schema.isPattern(/^(?!life\.billyhawkes\.com$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/),
).annotate({ identifier: "NewLifePlannerHostname" });

const deploymentConfig = Config.all({
  hostname: Config.schema(newHostname, "LIFE_PLANNER_HOSTNAME"),
  teamName: Config.NonEmptyString("CLOUDFLARE_ACCESS_TEAM"),
  owner: Config.schema(
    Schema.String.check(
      Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
    ).annotate({
      identifier: "AccessLoginEmail",
    }),
    "LIFE_PLANNER_ACCESS_EMAIL",
  ),
  image: Config.schema(pinnedImage, "LIFE_PLANNER_IMAGE"),
  connectorImage: Config.schema(pinnedImage, "CLOUDFLARED_IMAGE"),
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
    const {
      hostname,
      teamName,
      owner,
      image,
      connectorImage,
      context,
      active,
      databasePassword,
    } = yield* deploymentConfig;
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
    const url = `https://${hostname}`;
    const cluster = Kubernetes.KubeConfig({ context });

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
    const role = yield* Kubernetes.Manifest("DatabaseRole", {
      cluster,
      manifest: {
        apiVersion: "postgresql.cnpg.io/v1",
        kind: "DatabaseRole",
        metadata: { name, namespace: postgresNamespace },
        spec: {
          cluster: { name: postgresCluster },
          name: databaseName,
          login: true,
          passwordSecret: { name: roleSecret.name },
          databaseRoleReclaimPolicy: "retain",
        },
      },
    });
    const database = yield* Kubernetes.Manifest("Database", {
      cluster: role.connection,
      manifest: {
        apiVersion: "postgresql.cnpg.io/v1",
        kind: "Database",
        metadata: { name, namespace: postgresNamespace },
        spec: {
          cluster: { name: postgresCluster },
          name: databaseName,
          owner: databaseName,
          databaseReclaimPolicy: "retain",
        },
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
          allowedOrigins: [url],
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
                  podSelector: {
                    matchLabels: { "app.kubernetes.io/name": connectorName },
                  },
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
              ports: [{ containerPort: port }, { containerPort: runnerPort }],
              envFrom: [{ secretRef: { name: appSecrets.name } }],
              env: [
                { name: "PORT", value: String(port) },
                { name: "SITE_URL", value: url },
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

    const zoneId = yield* Cloudflare.Zone.resolveZoneId({
      accountId,
      hostname,
      zone: undefined,
    }).pipe(Effect.orDie);
    const access = yield* Cloudflare.Access.Application("Access", {
      type: "self_hosted",
      name: `Life Planner (${hostname})`,
      domain: hostname,
      sessionDuration: "24h",
      policies: [
        {
          name: `Life Planner owner (${hostname})`,
          decision: "allow",
          include: [{ email: owner }],
        },
      ],
    });
    const tunnel = yield* Cloudflare.Tunnel.Tunnel("Tunnel", {
      name: `planner-${hostname}`,
    });
    yield* Kubernetes.Deployment("Cloudflared", {
      cluster: appNamespace.connection,
      name: connectorName,
      namespace,
      image: connectorImage,
      serviceType: "ClusterIP",
      args: ["tunnel", "--no-autoupdate", "--metrics", "127.0.0.1:2000", "run"],
      env: { TUNNEL_TOKEN: tunnel.token },
      podTemplate: { spec: { automountServiceAccountToken: false } },
    });
    const ingress = yield* Cloudflare.Tunnel.Configuration("Ingress", {
      tunnelId: tunnel.tunnelId,
      ingress: [
        {
          hostname,
          service: Output.interpolate`http://${planner.serviceName}.${namespace}.svc.cluster.local:${port}`,
          originRequest: {
            access: { required: true, teamName, audTag: [access.aud] },
          },
        },
      ],
    });
    yield* Cloudflare.DNS.Record("Dns", {
      zoneId,
      name: hostname,
      type: "CNAME",
      content: Output.interpolate`${ingress.tunnelId}.cfargotunnel.com`,
      proxied: true,
    });
    return {
      url,
      namespace,
      active,
      assetsBucket: assets.bucketName,
    };
  }),
);
