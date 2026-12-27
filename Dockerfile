# Alchemy builds the runtime image. This target verifies the application and
# exports the client assets without requiring a Kubernetes cluster.
FROM oven/bun:1.5.0 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
RUN bun check && bun run test:backend && bun run build:client

FROM scratch AS client
COPY --from=build /app/dist/client /
