# Life Planner

Read `AGENTS.md` and `AGENTS.effect-ui.md` in the `@krakstack` reference. If the reference is unavailable or stale, use the current [shared guide](https://github.com/krakcons/krakstack/blob/main/AGENTS.md) and [Effect UI HTML guide](https://github.com/krakcons/krakstack/blob/main/AGENTS.effect-ui.md) on GitHub. The planner web app uses Effect UI HTML; the React web guide does not apply.

## Local rules

- Public-facing copy is English-only
- Use Effect UI `HtmlPlay` for mounted UI flows and `HtmlScene` for component interactions. Run `bun run test:ui`; this app does not use Playwright.

## Delivery

Unless the user requests otherwise, finish implementation work on `main` in the same session without waiting for a separate deploy request:

1. Check formatting with `bunx oxfmt@0.85.0 --check` followed by the changed, supported file paths. Skip generated files. Run `bun run lint`, `bun run build` and `bun run test` (backend and UI). Stop if any check fails.
2. Commit only the intended changes and push to `origin/main`. Deploy only from a clean checkout matching the pushed `main` commit. Never deploy a feature branch or a failed push.
3. Run `bun run deploy:production` locally. Preserve `.alchemy/planner`. Follow the [homelab instructions](README.md#homelab) for the verified SSH tunnel over Tailscale.
4. Verify `/api/health/ready` returns HTTP 200 and `{"status":"up"}` through a temporary loopback `kubectl --context desktop-02 -n life-planner port-forward service/life-planner-workers 3001:3000`. Close the forward and any temporary tunnel and remove temporary credentials.
5. Report the commit, checks, deployment and readiness result. If blocked, say which steps remain.
