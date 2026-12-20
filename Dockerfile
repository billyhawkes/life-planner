# syntax=docker/dockerfile:1
FROM oven/bun:1.5.0 AS base
WORKDIR /app

FROM base AS manifests
COPY package.json bun.lock bunfig.toml ./
COPY vendor/homelab-platform ./vendor/homelab-platform/

FROM manifests AS production-deps
RUN bun install --frozen-lockfile --production --omit peer

FROM manifests AS build
RUN bun install --frozen-lockfile
COPY tsconfig.json vite.config.ts alchemy.run.ts index.html ./
COPY src ./src
COPY scripts/*.ts ./scripts/
COPY public ./public
RUN bun run build

FROM base AS runtime
# The Assets service loads Xberg's platform-specific native module at runtime.
# Keep dependencies in a layer that can be reused when only app code changes.
COPY --link --from=production-deps /app/node_modules ./node_modules
COPY --link --from=build /app/dist ./
COPY --link --from=build /app/planner ./planner
USER bun
ENV PORT=3000
ENV NODE_ENV=production
ENV TZ=America/New_York
EXPOSE 3000
CMD ["./planner"]
