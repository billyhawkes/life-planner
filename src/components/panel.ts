import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cardVariants } from "@/components/effectcn/card";

export const panelClass = cardVariants({
  size: "sm",
  class: "card min-w-0 gap-3 py-4",
});

export const panel = <Msg>(
  h: Html.H<Msg>,
  title: string,
  content: View.Content<Msg>,
) =>
  h.section
    .class(panelClass)
    .attr("data-size", "sm")
    .children(
      h.header.children(h.h2.children(title)),
      h.section.children(content),
    );
