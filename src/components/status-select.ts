import { Schema } from "effect";
import { CircleCheck, CircleDashed, CircleDot } from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";
import { Select } from "effect/ui/kit";
import {
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectPopup,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/components/effectcn/select";
import { Status, statusLabels } from "@/lib/status";

export const statusStyles = {
  todo: { icon: CircleDashed, color: "text-muted-foreground" },
  "in-progress": { icon: CircleDot, color: "text-warning" },
  done: { icon: CircleCheck, color: "text-primary" },
};
const items = Status.literals.map((value) => ({ value, label: statusLabels[value] }));

export const StatusSelect = <Msg>(h: Html.H<Msg>, options: {
  key: string;
  status: typeof Status.Type;
  recordName?: string;
  compact: boolean;
  open: boolean;
  disabled: boolean;
  changeOpen: (open: boolean) => Msg;
  changeStatus: (status: typeof Status.Type) => Msg | undefined;
}) => {
  const { key, status, compact, recordName } = options;
  const iconOnly = recordName !== undefined;
  const label = iconOnly ? `Status for ${recordName}` : "Status";
  const renderIcon = (value: typeof Status.Type) => {
    const { icon: Icon, color } = statusStyles[value];
    return h.span.class("contents", color).attr("aria-hidden", "true").children(Icon(h, { size: 14 }));
  };
  return Select(h, {
    key,
    props: {
      ...(iconOnly ? {} : { name: "status" }),
      items,
      value: status,
      open: options.open,
      disabled: options.disabled,
      alignItemWithTrigger: false,
    },
    onEmit: (event) => {
      switch (event._tag) {
        case "RequestedOpen": return options.changeOpen(true);
        case "RequestedClose": return options.changeOpen(false);
        case "Picked": return Schema.is(Status)(event.value) ? options.changeStatus(event.value) : undefined;
      }
    },
    view: (select) => h.div.class(iconOnly ? "relative z-2 shrink-0" : compact && "min-w-0 max-w-full").children(
      SelectLabel(h, select, { class: iconOnly || compact ? "sr-only" : undefined }).children(label),
      SelectTrigger(h, select, {
        size: compact || iconOnly ? "sm" : "default",
        class: iconOnly
          ? `min-w-0 justify-center rounded-full border-0 bg-transparent p-0 shadow-none ${
              compact ? "size-5.5 [&_svg]:size-[17px]!" : "size-6.5 [&_svg]:size-4.5!"
            }`
          : compact
            ? "max-w-full min-w-0 rounded-md bg-muted/50 shadow-none"
            : "w-full min-w-0",
      })
        .attrs({ "aria-description": iconOnly ? statusLabels[status] : undefined, title: iconOnly ? statusLabels[status] : undefined })
        .children(
          renderIcon(status),
          !iconOnly && SelectValue(h, select, { class: "flex-1 text-start" }),
          !iconOnly && SelectIcon(h, select),
        ),
      SelectPositioner(h, select)?.children(
        SelectPopup(h, select, { class: "w-40 min-w-0" }).children(items.map((item) =>
          SelectItem(h, select, { value: item.value, class: "[&_svg]:text-current" }).key(item.value).children(
            renderIcon(item.value),
            SelectItemText(h, select).children(item.label),
            SelectItemIndicator(h, select, { value: item.value }),
          ),
        )),
      ),
    ),
  });
};
