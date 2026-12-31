import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Editor } from "@/lib/editor";

const initial = { open: false, fields: {} };

// Share the disclosure and unsaved settings between the dialog and expanded page.
export const ProjectSettings = Component.define({
  name: "ProjectSettings",
  restore: false,
  model: Schema.Struct({ open: Schema.Boolean, fields: Editor.fields.fields }),
  message: UiSchema.TaggedEnum({
    ToggledProjectSettings: { open: Schema.Boolean },
    Changed: { name: Schema.String, value: Schema.String },
    Expanded: { fields: Editor.fields.fields },
    Saved: {},
    Reset: {},
  }),
  shares: {
    value: ({ model }) => model,
    receives: ["ToggledProjectSettings", "Changed", "Expanded", "Saved", "Reset"],
  },
}).make({
  init: () => initial,
  update: {
    ToggledProjectSettings: ($, { open }) => $.evolve({ open }),
    Changed: ($, { name, value }) => $.evolve({ fields: { ...$.model.fields, [name]: value } }),
    Expanded: ($, { fields }) => $.evolve({ fields }),
    Saved: ($) => $.evolve({ fields: {} }),
    Reset: () => initial,
  },
});
