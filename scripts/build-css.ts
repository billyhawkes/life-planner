import tailwindcss from "@tailwindcss/vite";
import { build } from "vite";

await build({
  configFile: false,
  publicDir: false,
  plugins: [tailwindcss()],
  build: {
    emptyOutDir: false,
    rolldownOptions: {
      input: "src/styles/tailwind.css",
      output: { assetFileNames: "planner.css" },
    },
  },
});
