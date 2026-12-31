import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { BudgetCreateKind, BudgetCreateRequest } from "./index";

const Message = UiSchema.TaggedEnum({
  CreateBudget: { kind: BudgetCreateKind },
  BudgetBusyChanged: { busy: Schema.Boolean },
});

// The header can launch the same intake flow from any page.
export const BudgetIntake = Component.define({
  name: "BudgetIntake",
  restore: false,
  model: Schema.Struct({ create: Schema.NullOr(BudgetCreateRequest), busy: Schema.Boolean }),
  message: Message,
  shares: {
    value: ({ model }) => model,
    receives: ["CreateBudget"],
    collects: {
      schema: Schema.Boolean,
      onChange: (reports) => Message.BudgetBusyChanged({ busy: reports.some(Boolean) }),
    },
  },
}).make({
  init: () => ({ create: null, busy: false }),
  update: {
    CreateBudget: ($, { kind }) => $.model.busy ? $.model : $.evolve({
      create: { kind, sequence: ($.model.create?.sequence ?? 0) + 1 },
    }),
    BudgetBusyChanged: ($, { busy }) => $.evolve({ busy }),
  },
});
