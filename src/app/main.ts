import { mountPlanner } from "./mount";
import { isAssetsPath } from "@/routes/assets/route";

if (isAssetsPath(window.location.pathname)) {
  const { mountIntake } = await import("@/services/assets/client");
  mountIntake();
} else {
  mountPlanner();
}
