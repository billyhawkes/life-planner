import { Schema } from "effect";
import { UiSchema, Virtualizer } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox, VirtualList } from "effect/ui/kit";
import {
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxPopup,
  ComboboxPositioner,
  ComboboxSearchInput,
  type ComboboxParts,
} from "@/components/effectcn/combobox";
import { LucideIconView } from "@/components/record-icon";

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Searched: { query: Schema.String },
  Highlighted: { index: Schema.NullOr(Schema.Finite) },
  Picked: { value: Schema.String },
});
const Events = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const referenceTrigger = <Msg>(h: Html.H<Msg>, combobox: ComboboxParts, icon?: string) =>
  ComboboxButton(h, combobox, {
    class: icon ? "relative w-full min-w-0 pl-8" : "w-full min-w-0",
  }).children(
    icon && h.span
      .class("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground [&_img]:size-3.5 [&_svg]:size-3.5")
      .attr("aria-hidden", "true")
      .children(LucideIconView(h, icon)),
  );

export const TimeReferencePicker = Html.component({
  name: "TimeReferencePicker",
  props: Schema.Struct({
    options: Schema.Array(Schema.Struct({
      value: Schema.String,
      label: Schema.String,
      icon: Schema.optionalKey(Schema.String),
    })),
    value: Schema.String,
    disabled: Schema.Boolean,
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    query: Schema.String,
    highlighted: Schema.NullOr(Schema.Finite),
  }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ open: false, query: "", highlighted: null }),
  update: {
    Opened: ($) => $.evolve({ open: true, query: "", highlighted: null }),
    Closed: ($) => $.evolve({ open: false }),
    Searched: ($, { query }) => $.evolve({ query, highlighted: null }),
    Highlighted: ($, { index }) => $.evolve({ highlighted: index }),
    Picked: ($, { value }) => $.evolve({ open: false }).emit(Events.Picked({ value })),
  },
  view: (h, model) => Combobox(h, {
    props: {
      items: h.props.options,
      value: h.props.value || null,
      open: model.open,
      inputValue: model.query,
      inputInPopup: true,
      virtualized: true,
      disabled: h.props.disabled,
      autoHighlight: true,
      placeholder: "Choose a task or project",
    },
    onEmit: {
      RequestedOpen: () => Message.Opened(),
      RequestedClose: () => Message.Closed(),
      RequestedInputValue: ({ inputValue }) => Message.Searched({ query: inputValue }),
      Highlighted: ({ index, reason }) => reason === "pointer" ? undefined : Message.Highlighted({ index }),
      Picked: ({ value }) => typeof value === "string" ? Message.Picked({ value }) : undefined,
      Settled: () => undefined,
    },
    view: (combobox) => h.div.class("grid min-w-0 gap-1.5").children(
      ComboboxLabel(h, combobox).children("Task or project"),
      referenceTrigger(h, combobox, h.props.options.find(({ value }) => value === h.props.value)?.icon),
      ComboboxPositioner(h, combobox).children(
        ComboboxPopup(h, combobox).children(
          ComboboxSearchInput(h, combobox, { placeholder: "Search tasks and projects" }),
          ComboboxEmpty(h, combobox).children("No tasks or projects found."),
          ComboboxList(h, combobox, { class: "overflow-hidden p-0" }).children(
            VirtualList(h, {
              key: model.query,
              props: {
                count: combobox.items.length,
                itemSize: 32,
                initialCount: 10,
                ...(model.highlighted === null ? {} : {
                  scrollTo: { target: Virtualizer.ScrollTarget.Index({ index: model.highlighted }), align: "nearest" },
                }),
              },
              view: (list) => list.viewport(h.div.class(
                "max-h-[min(16rem,calc(var(--available-height,20rem)_-_2.5rem))] overflow-y-auto overscroll-contain",
              )).children(
                list.list(h.div.attr("role", "presentation")).children(
                  list.items.map((index) => {
                    const item = combobox.items[index]!;
                    const icon = h.props.options.find(({ value }) => value === item.value)?.icon;
                    const type = item.value.startsWith("project:") ? "project" : "task";
                    return list.item({
                      element: ComboboxItem(h, combobox, { value: item.value, class: "h-8" })
                        .attr("aria-label", `${item.label}, ${type}`),
                      index,
                    }).children(
                      h.span.class("flex min-w-0 items-center gap-2").children(
                        icon && h.span.class("shrink-0 text-muted-foreground [&_img]:size-3.5 [&_svg]:size-3.5")
                          .attr("aria-hidden", "true").children(LucideIconView(h, icon)),
                        h.span.class("truncate").children(item.label),
                      ),
                      ComboboxItemIndicator(h, combobox, { value: item.value }),
                    );
                  }),
                ),
              ),
            }),
          ),
        ),
      ),
      h.input.attrs({ type: "hidden", name: "reference", value: h.props.value }),
    ),
  }),
});
