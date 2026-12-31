import { Download } from "@krak-stack/registry/lucide-effect";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@/components/effectcn/button";
import { modal } from "@/components/editor/modal";
import { WorkoutsImport } from "../import-form";

const Events = UiSchema.TaggedEnum({ Close: {}, Exited: {}, Imported: {} });
const Message = UiSchema.TaggedEnum({
  OpenImport: {},
  CloseImport: {},
  ImportExited: {},
  BusyChanged: { busy: Schema.Boolean },
  Imported: {},
  Close: {},
  Exited: {},
  ParentClosing: {},
});

export const AddWorkoutDialog = Html.component({
  name: "AddWorkoutDialog",
  restore: false,
  props: Schema.Struct({ closing: Schema.Boolean, busy: Schema.Boolean }),
  slots: ["form"],
  model: Schema.Struct({
    status: Schema.NullOr(Schema.Literals(["open", "closing"])),
    busy: Schema.Boolean,
  }),
  events: Events,
  message: Message,
}).make({
  init: () => ({ status: null, busy: false }),
  onPropsChange: (props, previous) => props.closing && !previous.closing ? Message.ParentClosing() : undefined,
  update: {
    OpenImport: ($) => $.props.closing || $.props.busy || $.model.status !== null
      ? $.model : $.evolve({ status: "open" }),
    CloseImport: ($) => $.model.busy || $.model.status !== "open" ? $.model : $.evolve({ status: "closing" }),
    ImportExited: ($) => $.model.status === "closing" ? $.evolve({ status: null, busy: false }) : $.model,
    BusyChanged: ($, { busy }) => $.evolve({ busy }),
    Imported: ($) => $.evolve({ status: "closing", busy: false }).emit(Events.Imported()),
    Close: ($) => $.model.status === null && !$.props.busy ? $.emit(Events.Close()) : $.model,
    Exited: ($) => $.emit(Events.Exited()),
    ParentClosing: ($) => $.model.status === null ? $.model : $.evolve({ status: "closing", busy: false }),
  },
  view: (h, model) => modal(h, {
    title: "Add workout",
    // Keep the parent mounted through the nested dialog's exit transition.
    open: !h.props.closing || model.status !== null,
    busy: h.props.busy || model.busy,
    close: Message.Close(),
    exited: Message.Exited(),
    body: () => h.div.class("grid gap-3").children(
      Button(h, { variant: "outline", props: { disabled: h.props.busy }, onPress: Message.OpenImport() })
        .class("justify-self-start").children(Download(h), "Import Apple Health"),
      h.slots.form,
    ),
    nestedDialogs: [
      model.status !== null && modal(h, {
        key: "workout-import",
        title: "Import Apple Health",
        open: model.status === "open",
        busy: model.busy,
        close: Message.CloseImport(),
        exited: Message.ImportExited(),
        body: () => WorkoutsImport(h, {
          props: {},
          onEmit: {
            Back: () => Message.CloseImport(),
            Imported: () => Message.Imported(),
            BusyChanged: ({ busy }) => Message.BusyChanged({ busy }),
          },
        }),
      }),
    ],
  }),
});
