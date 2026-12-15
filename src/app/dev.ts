import "../styles/tailwind.css";
import { DevTools } from "@effect/ui-devtools";
import { mountPlanner } from "./mount";
import { isAssetsPath } from "@/routes/assets/route";

if (isAssetsPath(window.location.pathname)) {
  const { mountIntake } = await import("@/services/assets/client");
  mountIntake();
} else {
  mountPlanner(
    DevTools.layer({
      server: "http://127.0.0.1:4774",
      position: "TopRight",
      exclude: ["Tick"],
      webMcp: false,
    }),
  );
}
