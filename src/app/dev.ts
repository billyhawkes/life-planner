import "../styles/tailwind.css";
import { DevTools } from "@effect/ui-devtools";
import { mountPlanner } from "./mount";
import { isAssetsPath } from "@/routes/assets/route";

// Private records can be opened from any page via the global Create menu.
// Only enable recording on a local instance populated exclusively with fixtures.
if (
  import.meta.env.VITE_SYNTHETIC_DATA_DEVTOOLS === "true" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) &&
  !isAssetsPath(window.location.pathname)
) {
  mountPlanner(
    DevTools.layer({
      server: "http://127.0.0.1:4774",
      position: "TopRight",
      exclude: ["Tick"],
      webMcp: false,
    }),
  );
} else {
  mountPlanner();
}
