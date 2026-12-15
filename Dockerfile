FROM oven/bun:1.4.0 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY tsconfig.json index.html ./
COPY src ./src
COPY scripts/build-browser.ts ./scripts/build-browser.ts
COPY public ./public
RUN bun run build

FROM oven/bun:1.4.0
WORKDIR /app
COPY --from=build --chown=bun:bun /app/dist ./
# The Assets service loads Xberg's platform-specific native module at runtime.
COPY --from=build --chown=bun:bun /app/node_modules ./node_modules
USER bun
ENV PORT=3000
ENV NODE_ENV=production
ENV TZ=America/New_York
EXPOSE 3000
CMD ["bun", "server.js"]
