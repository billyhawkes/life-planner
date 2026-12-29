import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import { Effect } from "effect";
import { hostname, service } from "./infra/production";

// Share the Cloudflare state backend with MediaServer so its single tunnel
// configuration can consume the route without either stack rewriting the other.
export default Alchemy.Stack(
  "LifePlannerEdge",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    if ((yield* Alchemy.Stage) !== "production")
      return yield* Effect.die("Planner edge is production-only");

    const login = Cloudflare.Access.IdentityProvider.lookup({ type: "cloudflare" });
    const policy = Cloudflare.Access.Policy.lookup({
      name: "Allow Billy to administer media services",
    });
    const tunnel = Cloudflare.Tunnel.Tunnel.lookup({ name: "desktop-02-media" });
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
    const zoneId = yield* Cloudflare.Zone.resolveZoneId({
      accountId,
      zone: "billyhawkes.com",
      hostname,
    }).pipe(Effect.orDie);

    // The planner has no application login. Keep Access on stack removal.
    const access = yield* Cloudflare.Access.Application("LifePlannerAccess", {
      type: "self_hosted",
      name: "LifePlanner media admin",
      domain: hostname,
      sessionDuration: "24h",
      appLauncherVisible: true,
      allowedIdps: [login.identityProviderId],
      autoRedirectToIdentity: true,
      policies: [policy.policyId],
      oauthConfiguration: {
        enabled: true,
        dynamicClientRegistration: {
          enabled: true,
          allowAnyOnLocalhost: true,
          allowAnyOnLoopback: true,
        },
        grant: { accessTokenLifetime: "15m", sessionDuration: "336h" },
      },
    }).pipe(Alchemy.RemovalPolicy.retain(true));

    yield* Cloudflare.DNS.Record("LifePlannerDns", {
      zoneId,
      name: access.domain,
      type: "CNAME",
      content: Output.interpolate`${tunnel.tunnelId}.cfargotunnel.com`,
      proxied: true,
      comment: "Managed by Alchemy for desktop-02; protected by Access",
    });

    return { hostname, service: `http://${service}` };
  }),
);
