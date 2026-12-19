import { Schema } from "effect";

export const LucideIconName = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  Schema.isMaxLength(100),
).annotate({ identifier: "LucideIconName" });
