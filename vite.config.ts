import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type ServerOptions } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Keep the plugin's HMR hooks, but reuse the shared DevTools server.
const { configureServer: _configureDevTools, ...hotReload } =
  DevToolsVite.plugin({ overlay: false });

const devServer = (mode: string): ServerOptions => {
  const env = loadEnv(mode, import.meta.dirname, ["PORT", "PLANNER_API_URL"]);
  const port = Number(env.PORT) || 3000;
  const target = env.PLANNER_API_URL;
  return {
    port,
    strictPort: true,
    proxy: target ? {
      "/api": {
        target,
        configure: (proxy) => {
          // Only translate the Vite app's origin for the Worker's upload checks.
          proxy.on("proxyReq", (outgoing, request) => {
            if (request.headers.origin === `http://localhost:${port}`)
              outgoing.setHeader("origin", target);
          });
        },
      },
    } : {},
  };
};

export default defineConfig(({ mode }) => ({
  plugins: [
    hotReload,
    {
      name: "planner-motion",
      // Match the CSS policy for UI libraries that query motion in JavaScript.
      transform: {
        filter: {
          id: /node_modules\/(?:effect\/dist\/ui|@krak-stack\/registry\/dist\/components|@tanstack\/charts\/dist)\//,
          code: /\(prefers-reduced-motion: reduce\)/,
        },
        handler: (code) =>
          code.replaceAll("(prefers-reduced-motion: reduce)", "not all"),
      },
    },
    tailwindcss(),
    VitePWA({
      filename: "service-worker.js",
      manifest: false, // Keep the existing manifest and install shortcuts.
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        // Document requests must reach Cloudflare Access so it can renew expired sessions.
        navigateFallback: null,
        globPatterns: ["**/*.{js,css,woff2,png,svg,webmanifest}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    // Registry modules also import the app's EffectCN components through @.
    alias: { "@": `${import.meta.dirname}/src` },
    dedupe: ["effect"],
  },
  build: {
    outDir: "dist/client",
    assetsDir: "static",
    // Splitting shared Effect modules can break initialization order.
    chunkSizeWarningLimit: 2700,
  },
  server: devServer(mode),
}));
