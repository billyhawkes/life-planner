import { build, type BuildConfig } from "bun";
import { fileURLToPath } from "node:url";

export const buildBrowser = (
  output?: Pick<BuildConfig, "outdir" | "naming" | "minify">,
) =>
  build({
    ...output,
    entrypoints: [
      fileURLToPath(new URL("../src/app/main.ts", import.meta.url)),
    ],
    target: "browser",
    conditions: ["production"],
    plugins: [
      {
        name: "krakstack-effectcn",
        setup(builder) {
          // KrakStack's HTML exports reference the consumer-installed EffectCN files.
          builder.onResolve(
            { filter: /^@\/components\/effectcn\/[\w-]+$/ },
            ({ path }) => ({
              path: fileURLToPath(
                new URL(`../src/${path.slice(2)}.ts`, import.meta.url),
              ),
            }),
          );
        },
      },
    ],
  });

if (import.meta.main) {
  await buildBrowser({
    outdir: "dist",
    naming: "planner-ui.js",
    minify: true,
  });
}
