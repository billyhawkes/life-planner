import { createHash } from "node:crypto";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Kubernetes from "@alchemy.run/kubernetes";
import { HomeLabCluster, HomeLabLocalStage } from "@billyhawkes/homelab-platform";
import * as Cnpg from "@krak-stack/registry/providers/cnpg";
import * as K8s from "@krak-stack/registry/providers/kubernetes";
import * as Kubectl from "@krak-stack/registry/providers/kubectl";
import * as Alchemy from "alchemy";
import * as Command from "alchemy/Command";
import * as Output from "alchemy/Output";
import { Config, Effect, Layer, Redacted, Schema } from "effect";

const namespace = "life-planner";
const name = "life-planner-app";
const databaseName = "life_planner";
const siteUrl = "https://life.billyhawkes.com";
const port = 3000;
const runnerPort = 3443;
const day = 24 * 60 * 60;
const releaseImage = "ghcr.io/billyhawkes/life-planner:main";
const pinnedImage = Schema.String.check(
  Schema.isPattern(/^[\w./:-]+@sha256:[0-9a-f]{64}$/),
).annotate({ identifier: "PinnedContainerImage" });
const deploymentImage = Config.schema(
  Schema.Union([Schema.Literal(releaseImage), pinnedImage]),
  "LIFE_PLANNER_IMAGE",
);

const databaseUrl = (host: string, port: number, password: Redacted.Redacted<string>) =>
  Redacted.make(
    `postgresql://${databaseName}:${encodeURIComponent(Redacted.value(password))}@${host}:${port}/${databaseName}`,
  );

const probe = (path: string, settings: Record<string, number>) => ({
  httpGet: { path: `/api/health/${path}`, port },
  ...settings,
});

export default Alchemy.Stack(
  "LifePlannerApp",
  {
    providers: Layer.mergeAll(
      Kubernetes.providers(),
      Alchemy.RandomProvider(),
      // Cloudflare already includes the command providers used by Kubectl.
      Layer.unwrap(Effect.map(
        HomeLabLocalStage,
        (local) => local ? Kubectl.providers() : Cloudflare.providers(),
      )),
    ),
    // Destroy selects the state store without running the stack body.
    state: Layer.unwrap(Effect.map(
      HomeLabLocalStage,
      (local) => local ? Alchemy.localState() : Cloudflare.state(),
    )),
  },
  Effect.gen(function* () {
    // HomeLabCluster supplies kind with the CNPG operator in dev, or the production kubeconfig.
    const target = yield* HomeLabCluster;
    const setup = yield* Effect.gen(function* () {
      if (target.mode === "local") {
        const postgresNamespace = yield* K8s.Namespace("PostgresNamespace", {
          cluster: target.cluster,
          metadata: { name: "postgres-system" },
        });
        return {
          mode: target.mode,
          kubeconfig: target.kubeconfig,
          postgresNamespace,
          postgresConnection: target.postgresConnection,
        };
      }

      const image = yield* deploymentImage;
      const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
      const r2Endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
      const appNamespace = yield* K8s.Namespace("Namespace", {
        cluster: target.cluster,
        metadata: { name: namespace },
      }).pipe(Alchemy.RemovalPolicy.retain(true));
      // Keep the existing resource ID so the app keeps its current bucket and objects.
      const bucket = yield* Cloudflare.R2.Bucket("Assets", {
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
      const bucketToken = yield* Cloudflare.ApiToken.AccountApiToken("AssetsToken", {
        policies: [
          {
            effect: "allow",
            permissionGroups: [
              "Workers R2 Storage Bucket Item Read",
              "Workers R2 Storage Bucket Item Write",
            ],
            resources: Output.map(bucket.bucketName, (name) => ({
              [`com.cloudflare.edge.r2.bucket.${accountId}_default_${name}`]: "*",
            })),
          },
        ],
      });
      const bucketCredentials = yield* K8s.Secret("AssetsSecret", {
        cluster: appNamespace.connection,
        metadata: { name: "planner-assets", namespace: appNamespace.name },
        stringData: {
          AWS_ACCESS_KEY_ID: bucketToken.tokenId,
          // R2's S3 secret is the SHA-256 hex digest of the API token.
          AWS_SECRET_ACCESS_KEY: Output.map(bucketToken.value, (value) =>
            Redacted.make(createHash("sha256").update(Redacted.value(value)).digest("hex"))),
          AWS_REGION: "auto",
        },
      });
      const backupStore = yield* Cnpg.ObjectStore("PostgresBackupStore", {
        cluster: bucketCredentials.connection,
        metadata: { name: "postgres-backups", namespace: appNamespace.name },
        spec: {
          retentionPolicy: "30d",
          configuration: {
            destinationPath: Output.interpolate`s3://${bucket.bucketName}/backups/postgres/`,
            endpointURL: r2Endpoint,
            s3Credentials: {
              accessKeyId: { name: bucketCredentials.name, key: "AWS_ACCESS_KEY_ID" },
              secretAccessKey: { name: bucketCredentials.name, key: "AWS_SECRET_ACCESS_KEY" },
              region: { name: bucketCredentials.name, key: "AWS_REGION" },
            },
            data: { compression: "gzip" },
            wal: { compression: "gzip" },
          },
        },
      });
      return {
        mode: target.mode,
        image,
        r2Endpoint,
        bucket,
        bucketCredentials,
        backupStore,
        postgresNamespace: appNamespace,
        postgresConnection: backupStore.connection,
      };
    });
    const local = setup.mode === "local";
    const postgresNamespace = setup.postgresNamespace.name;
    const postgres = yield* Cnpg.Cluster("DedicatedPostgres", {
      cluster: setup.postgresConnection,
      metadata: { name: local ? "postgres-local" : "postgres", namespace: postgresNamespace },
      spec: local ? { instances: 1, storage: { size: "1Gi" } } : {
        instances: 1,
        imageName: "ghcr.io/cloudnative-pg/postgresql:18.3",
        enableSuperuserAccess: false,
        storage: { size: "20Gi", storageClass: "longhorn-apps" },
        affinity: { nodeSelector: { "kubernetes.io/hostname": target.context } },
        resources: { requests: { cpu: "100m", memory: "256Mi" }, limits: { memory: "1Gi" } },
        plugins: [
          {
            name: Cnpg.barmanPluginName,
            isWALArchiver: true,
            parameters: { barmanObjectName: setup.backupStore.name },
          },
        ],
      },
    }).pipe(Alchemy.RemovalPolicy.retain(!local));
    const password = yield* Alchemy.makeRandom(local ? "LocalDatabasePassword" : "ProductionDatabasePassword");
    const metadata = { name, namespace: postgresNamespace };
    const databaseCluster = { name: postgres.name };
    const roleSecret = yield* K8s.Secret("DedicatedDatabaseRoleSecret", {
      cluster: postgres.connection,
      metadata: { name: "planner-db-role", namespace: postgresNamespace },
      type: "kubernetes.io/basic-auth",
      stringData: { username: databaseName, password },
    });
    const role = yield* Cnpg.DatabaseRole("DedicatedDatabaseRole", {
      cluster: postgres.connection,
      metadata,
      spec: {
        cluster: databaseCluster,
        name: databaseName,
        login: true,
        passwordSecret: { name: roleSecret.name },
        databaseRoleReclaimPolicy: "retain",
      },
    });
    const database = yield* Cnpg.Database("DedicatedDatabase", {
      cluster: postgres.connection,
      metadata,
      spec: {
        cluster: databaseCluster,
        name: databaseName,
        // Wait for the role resource while using its SQL name as the owner.
        owner: Output.map(role.name, () => databaseName),
        databaseReclaimPolicy: "retain",
      },
    });

    if (local) {
      const { appPort, databasePort } = yield* Config.all({
        appPort: Config.Port("LIFE_PLANNER_LOCAL_PORT").pipe(Config.withDefault(port)),
        databasePort: Config.Port("LIFE_PLANNER_LOCAL_DB_PORT").pipe(Config.withDefault(55432)),
      });
      const kubectlFlags = {
        context: target.context,
        kubeconfig: setup.kubeconfig,
        namespace: postgresNamespace,
      };
      const clusterReady = yield* Kubectl.Wait("PostgresReady", {
        args: [Output.interpolate`cluster/${postgres.name}`],
        after: database.name,
        flags: { ...kubectlFlags, for: "condition=Ready", timeout: "300s" },
        timeout: "6 minutes",
        memo: false,
      });
      const databaseReady = yield* Kubectl.Wait("DatabaseReady", {
        args: [
          Output.interpolate`databaserole/${role.name}`,
          Output.interpolate`database/${database.name}`,
        ],
        after: clusterReady.hash,
        flags: {
          ...kubectlFlags,
          for: "jsonpath={.status.applied}=true",
          timeout: "120s",
        },
        timeout: "3 minutes",
        memo: false,
      });
      const forward = yield* Kubectl.PortForward("PostgresPortForward", {
        target: Output.interpolate`service/${postgres.name}-rw`,
        port: databasePort,
        remotePort: 5432,
        after: databaseReady.hash,
        flags: { ...kubectlFlags, "pod-running-timeout": "30s" },
      });
      const app = yield* Command.Dev("Planner", {
        command: "bun run dev:vite --host 127.0.0.1 --bypass-lock",
        port: appPort,
        env: {
          DATABASE_URL: Output.map(Output.all(forward.url, password), ([, value]) =>
            databaseUrl("127.0.0.1", databasePort, value)),
          SITE_URL: `http://localhost:${appPort}`,
          ASSETS_ENABLED: "false",
        },
      });
      return { url: app.url, context: target.context, kubeconfig: setup.kubeconfig };
    }

    const { image, r2Endpoint, bucket, bucketCredentials, postgresNamespace: appNamespace } = setup;
    yield* Cnpg.ScheduledBackup("PostgresDailyBackup", {
      cluster: postgres.connection,
      metadata: { name: "postgres-daily", namespace: appNamespace.name },
      spec: {
        cluster: { name: postgres.name },
        schedule: "0 0 7 * * *",
        immediate: false,
        backupOwnerReference: "self",
        method: "plugin",
        pluginConfiguration: { name: Cnpg.barmanPluginName },
      },
    });
    const dbSecret = yield* K8s.Secret("DedicatedDatabaseConnection", {
      cluster: database.connection,
      metadata: { name: "planner-db-dedicated", namespace: appNamespace.name },
      stringData: {
        uri: Output.map(
          Output.all(postgres.name, appNamespace.name, password),
          ([name, namespace, value]) => databaseUrl(`${name}-rw.${namespace}.svc.cluster.local`, 5432, value),
        ),
      },
    });

    const env = {
      PORT: String(port),
      SITE_URL: siteUrl,
      ASSETS_ENABLED: "true",
      AWS_ENDPOINT_URL: r2Endpoint,
      S3_BUCKET: bucket.bucketName,
      WORKFLOW_RUNNER_PORT: String(runnerPort),
    };
    const peers = { matchLabels: { "app.kubernetes.io/name": name } };
    const network = yield* K8s.NetworkPolicy("PlannerNetwork", {
      cluster: appNamespace.connection,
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
    });
    const planner = yield* Kubernetes.Deployment("Planner", {
      cluster: network.connection,
      name,
      namespace,
      image,
      port,
      replicas: 2,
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
              envFrom: [{ secretRef: { name: bucketCredentials.name } }],
              env: [
                ...Object.entries(env).map(([name, value]) => ({ name, value })),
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
      ? [
        "keel.sh/policy=force",
        "keel.sh/trigger=poll",
        "keel.sh/match-tag=true",
        "keel.sh/pollSchedule=@every 2m",
      ]
      : [
        "keel.sh/policy=none",
        "keel.sh/trigger-",
        "keel.sh/match-tag-",
        "keel.sh/pollSchedule-",
      ];
    yield* Kubectl.Annotate("KeelAnnotations", {
      args: [Output.interpolate`deployment/${planner.deploymentName}`, ...keel],
      flags: { context: target.context, namespace, overwrite: true },
      timeout: "30 seconds",
      memo: false,
    });

    return {
      url: siteUrl,
      namespace,
      assetsBucket: bucket.bucketName,
    };
  }),
);
