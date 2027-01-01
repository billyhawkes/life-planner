# Life Planner

Read `AGENTS.md` and `AGENTS.effect-ui.md` in the `@krakstack` reference.

## Local rules

- English-only public-facing copy.
- Use `bun run test:ui` for UI tests.
- Run `bun run build` before committing code changes.

## Delivery

Unless requested otherwise, commit and push completed work
to `main`, then run `bun run deploy:production` locally.
Follow the [homelab instructions](README.md#homelab).
Verify `/api/health/ready` and report the result.
