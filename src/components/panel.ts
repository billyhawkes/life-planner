import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cardVariants } from "@/components/effectcn/card";

export const panelClass = cardVariants({
  size: "sm",
  class: "min-w-0 gap-3 overflow-visible py-4",
});

export const panel = <Msg>(
  h: Html.H<Msg>,
  title: string,
  content: View.Content<Msg>,
  options: {
    action?: View.Content<Msg> | undefined;
    slot?: string | undefined;
  } = {},
) =>
  h.section
    .class(panelClass)
    .attrs({
      "aria-label": title,
      "data-size": "sm",
      "data-slot": options.slot,
    })
    .children(
      h.header
        .class("flex items-center justify-between gap-2 px-4")
        .children(h.h2.class("font-semibold").children(title), options.action),
      h.section.class("px-4").children(content),
    );
