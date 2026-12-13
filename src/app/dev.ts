import "../styles/tailwind.css";
import { DevTools } from "@effect/ui-devtools";
import { mountPlanner } from "./mount";

mountPlanner(
  DevTools.layer({
    server: "http://127.0.0.1:4774",
    position: "TopRight",
    exclude: ["Tick"],
    webMcp: false,
  }),
);
