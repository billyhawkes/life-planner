import type { createLucideIcon } from "@krak-stack/registry/lucide-effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cardVariants } from "@/components/effectcn/card";

export const panelClass = cardVariants({
  size: "sm",
  class: "min-w-0 gap-3 overflow-visible py-4",
});

type PanelIcon = ReturnType<typeof createLucideIcon>;

export const panelTitle = <Msg>(h: Html.H<Msg>, title: string, icon: PanelIcon) =>
  h.h2.class("flex items-center gap-2 font-semibold").children(
    icon(h, { size: 18, strokeWidth: 1.7, className: "shrink-0 text-muted-foreground" }),
    title,
  );

export const panel = <Msg>(
  h: Html.H<Msg>,
  title: string,
  content: View.Content<Msg>,
  options: {
    icon: PanelIcon;
    action?: View.Content<Msg> | undefined;
    slot?: string | undefined;
  },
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
        .children(panelTitle(h, title, options.icon), options.action),
      h.section.class("px-4").children(content),
    );
