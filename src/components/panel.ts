import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

export const panel = <Msg>(
  h: Html.H<Msg>,
  title: string,
  content: View.Content<Msg>,
) =>
  h.section
    .class("card")
    .attr("data-size", "sm")
    .children(
      h.header.children(h.h2.children(title)),
      h.section.children(content),
    );
