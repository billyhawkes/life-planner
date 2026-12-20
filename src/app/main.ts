import "../styles/tailwind.css";
import { mountPlanner } from "./mount";
import { isAssetsPath } from "@/routes/assets/route";

if (
  import.meta.env.DEV &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) &&
  !isAssetsPath(window.location.pathname)
) {
  void import("@effect/ui-devtools").then(({ DevTools }) => {
    mountPlanner(
      DevTools.layer({
        server: "http://127.0.0.1:4774",
        position: "TopRight",
        exclude: ["Tick"],
        webMcp: false,
      }),
    );
  });
} else {
  mountPlanner();
}
