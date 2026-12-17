import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { Sortable } from "effect/ui/kit";

// Sortable owns the gesture. This mount only styles the active row and day.
export const TrackRecordDrag = Mount.makeStream(
  "TrackRecordDrag",
  { args: { disabled: Schema.Boolean, pending: Schema.Array(Schema.String) } },
  (node: HTMLElement, { disabled }, changes) => {
    let row: HTMLElement | null = null;
    let target: Element | null = null;
    let origin: string | undefined;
    let dropped: string | undefined;

    const find = (attribute: string, id: string) =>
      node.querySelector(`[${attribute}="${CSS.escape(id)}"]`);
    const highlight = (next: Element | null) => {
      if (target === next) return;
      target?.removeAttribute("data-drop-active");
      target = next;
      target?.setAttribute("data-drop-active", "");
    };
    const keepOffset = (event: PointerEvent) => {
      if (!row || !event.isPrimary || event.button !== 0) return;
      // TrackDrag clears its translation in the bubbling pointerup handler.
      row.style.setProperty("--record-drop-x", row.style.getPropertyValue("--sortable-drag-x"));
      row.style.setProperty("--record-drop-y", row.style.getPropertyValue("--sortable-drag-y"));
    };
    const clear = () => {
      node.ownerDocument.removeEventListener("pointerup", keepOffset, true);
      row?.removeAttribute("data-record-dragging");
      row?.style.removeProperty("--record-drop-x");
      row?.style.removeProperty("--record-drop-y");
      row = null;
      origin = undefined;
      dropped = undefined;
      highlight(null);
    };

    // Use the dropped record's pending state without cancelling unrelated drags.
    return Sortable.trackDrag(node, { disabled }, changes.pipe(
      Stream.tap(({ pending }) => Effect.sync(() => {
        if (dropped !== undefined && !pending.includes(dropped)) clear();
      })),
      Stream.map(({ disabled }) => ({ disabled })),
    )).pipe(
      Stream.tap((event) => Effect.sync(() => {
        switch (event._tag) {
          case "Started":
            clear();
            origin = event.from.list;
            row = node.querySelector<HTMLElement>(`[${Sortable.item}="${CSS.escape(event.id)}"]`);
            if (row) {
              row.setAttribute("data-record-dragging", "");
              node.ownerDocument.addEventListener("pointerup", keepOffset, true);
            }
            break;
          case "Over":
            highlight(event.to.list === origin ? null : find(Sortable.list, event.to.list));
            break;
          case "Out":
            highlight(null);
            break;
          case "Dropped":
            if (row && event.from.list !== event.to.list) {
              node.ownerDocument.removeEventListener("pointerup", keepOffset, true);
              dropped = event.id;
              row.setAttribute("data-record-dragging", "pending");
              highlight(null);
            } else clear();
            break;
          case "Cancelled":
            clear();
            break;
        }
      })),
      Stream.ensuring(Effect.sync(clear)),
    );
  },
);
