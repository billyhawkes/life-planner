import type { EditorConfiguration } from "@krak-stack/registry/rich-text-editor/html";
import { DescriptionNavigationExtension } from "./extensions/description-navigation";
import { ReferenceExtension } from "./extensions/reference";
import { TaskCaptureExtension, taskButton } from "./extensions/task-capture";
import { search } from "./reference-search";

const pick = [DescriptionNavigationExtension, ReferenceExtension.configure({ search })];

// KrakStack keys the mounted component by its extension and toolbar callbacks.
export const editors: Record<"basic" | "pick" | "create", EditorConfiguration> = {
  basic: {
    extensions: (defaults) => [...defaults, DescriptionNavigationExtension, ReferenceExtension],
  },
  pick: {
    extensions: (defaults) => [...defaults, ...pick],
  },
  create: {
    extensions: (defaults) => [...defaults, ...pick, TaskCaptureExtension],
    toolbar: (defaults) => [...defaults, taskButton],
  },
};
