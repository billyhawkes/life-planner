import { Dialog } from "effect/ui/kit";
import { Maximize2, Trash2 } from "@krak-stack/registry/lucide-effect";
import { Button } from "@/components/effectcn/button";
import { DialogBackdrop, DialogCloseIcon, DialogPopup, DialogTitle, DialogViewport, type DialogSize } from "@/components/effectcn/dialog";
import { Html } from "effect/ui/html";
import { type View } from "effect/ui";


export const modal = <Msg, R = never, const Nested extends View.Children<Msg> = []>(
  h: Html.H<Msg>,
  options: {
    key?: string;
    title: string;
    hideTitle?: boolean;
    open: boolean;
    close: Msg;
    exited: Msg;
    busy: boolean;
    size?: DialogSize | undefined;
    expand?: Msg | undefined;
    remove?: Msg | undefined;
    removeLabel?: string | undefined;
    autosave?: View.Content<Msg> | undefined;
    timer?: View.Content<Msg> | undefined;
    body: () => View.Content<Msg, R> | null;
    nestedDialogs?: Nested | undefined;
  },
) =>
  Dialog(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props: { open: options.open, disablePointerDismissal: options.busy },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => options.close,
      Settled: ({ open }) => (open ? undefined : options.exited),
    },
    view: (dialog) =>
      dialog.portal(h.div)?.children(
        DialogBackdrop(h, dialog),
        DialogViewport(h, dialog, { size: options.size, class: "grid-cols-1 grid-rows-1" }).children(
          DialogPopup(h, dialog, {
            size: options.size,
            class: `min-w-0 max-h-[calc(100dvh-2rem)] overflow-hidden ${options.hideTitle ? "p-4" : ""}`,
          }).children(
            DialogTitle(h, dialog, {
              class: options.hideTitle ? "sr-only" : "shrink-0 pr-8",
            }).children(options.title),
            // Leave room for focus rings without shifting the form.
             h.section
                .class("-m-1.5 min-h-0 overflow-auto overscroll-contain p-1.5",
                  options.autosave !== undefined
                    ? options.expand !== undefined ? "[--planner-name-action-inset:10rem]" : "[--planner-name-action-inset:8rem]"
                    : options.timer !== undefined && "[--planner-name-action-inset:6.5rem]")
                .children(options.body()),
              (options.timer !== undefined || options.remove !== undefined || options.expand !== undefined) &&
                h.div.class("absolute top-3.5 end-11 flex items-center gap-1").children(
                  options.timer,
                  options.autosave,
                  options.remove !== undefined && editorTrash(h, options.removeLabel ?? "Delete task", options.remove, options.busy),
                  options.expand !== undefined && Button(h, {
                    variant: "ghost",
                    size: "icon-sm",
                    class: "text-muted-foreground",
                    props: { type: "button", disabled: options.busy },
                    onPress: options.expand,
                  }).attrs({ "aria-label": "Expand editor", title: "Expand editor" }).children(Maximize2(h)),
                ),
            DialogCloseIcon(h, dialog).attr("disabled", options.busy ? "" : undefined),
          ),
        ),
        options.nestedDialogs,
      ) ?? h.span.attr("hidden", ""),
  });

export const editorTrash = <Msg>(
  h: Html.H<Msg>, label: string, remove: Msg, busy: boolean,
) => Button(h, {
  variant: "ghost",
  size: "icon-sm",
  class: "text-muted-foreground hover:text-destructive",
  props: { type: "button", disabled: busy },
  onPress: remove,
}).attrs({ "aria-label": label, title: label }).children(Trash2(h));

export const editorPageActions = <Msg>(
  h: Html.H<Msg>,
  { item, busy, remove, autosave, timer }: {
    item: "note" | "task";
    busy: boolean;
    remove?: Msg | undefined;
    autosave?: View.Content<Msg> | undefined;
    timer?: View.Content<Msg> | undefined;
  },
) =>
  h.div.class("flex items-center gap-1").children(
    timer,
    autosave,
    remove !== undefined && editorTrash(h, `Delete ${item}`, remove, busy),
  );
