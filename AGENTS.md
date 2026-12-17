# Life Planner

Read `AGENTS.md` and `AGENTS.effect-ui.md` in the `@krakstack` reference. If the reference is unavailable or stale, use the current [shared guide](https://github.com/krakcons/krakstack/blob/main/AGENTS.md) and [Effect UI HTML guide](https://github.com/krakcons/krakstack/blob/main/AGENTS.effect-ui.md) on GitHub. The planner web app uses Effect UI HTML; the React web guide does not apply.

## Local rules

- Public-facing copy is English-only
- Use Effect UI `HtmlPlay` for mounted UI flows and `HtmlScene` for component interactions. Run `bun run test:ui`; this app does not use Playwright.
- Before committing or pushing code changes, run `bun run build`. It runs `bun check`, just like the Container image workflow; passing tests or lint is not a substitute.
- For changes to the Dockerfile, build context, dependencies, or build scripts, also run `docker build --platform linux/amd64 .`. Report any verification you couldn't run.
