import { MarkdownInput } from "@krak-stack/registry/markdown-input/html";
import type { Html } from "effect/ui/html";
import { Textarea } from "@/components/effectcn/textarea";

export const taskNotes = <Msg>(
  h: Html.H<Msg>,
  { value, disabled, change }: {
    value: string;
    disabled: boolean;
    change: (value: string) => Msg;
  },
) =>
  h.div.class("group/notes grid min-w-0").children(
    MarkdownInput(h, {
      props: {
        value,
        disabled,
        label: "Task notes",
        features: { toolbar: false },
        messages: { placeholder: "Add notes… · Press / for formatting" },
        className: "border-0! bg-transparent! has-[[role=textbox][aria-describedby]]:hidden group-has-[textarea:focus]/notes:hidden " +
          "[&>.min-h-36]:px-1! [&>.min-h-36]:pt-0! [&>.min-h-36]:before:start-1! [&>.min-h-36]:before:top-0! " +
          "[&_[role=textbox]:focus-visible]:ring-0! " +
          "[&_[role=listbox][popover]]:border-0 [&_[role=listbox][popover]]:outline-none",
      },
      onEmit: ({ value }) => change(value),
    }),
    // The rich editor describes its textbox with a notice only for unsupported Markdown.
    // Keep the fallback visible while focused so correcting that Markdown doesn't move focus.
    Textarea(h, {
      autoResize: true,
      class: "hidden min-h-36 border-0 bg-transparent px-1 pt-0 pb-3 shadow-none focus:block focus-visible:ring-0 " +
        "group-has-[[role=textbox][aria-describedby]]/notes:block",
    })
      .attrs({
        "aria-label": "Task notes (plain text)",
        placeholder: "Add notes…",
        disabled: disabled ? "" : undefined,
        maxlength: "2000",
      })
      .prop("value", value)
      .on("input", ({ value }) => change(value)),
    h.input.attrs({ type: "hidden", name: "notes", value }),
  );
