import { Mount } from "effect/ui";
import { Effect, Queue, Schema, Stream } from "effect";
import type { EditMode } from "@/services/timeline/adjustment";
import { TimelineEditMode } from "./timeline-drag";

type TouchDrop = {
  id: string;
  mode: EditMode;
  day: string;
  y: number;
  height: number;
  offset: number;
};

export const TrackTimelineTouch = Mount.makeStream(
  "TrackTimelineTouch",
  { args: {} },
  (node: HTMLElement) =>
    Stream.callback<TouchDrop>((queue) => {
      const controller = new AbortController();
      const { signal } = controller;
      let drag:
        | {
            pointer: number;
            handle: HTMLElement;
            grid: HTMLElement;
            id: string;
            mode: EditMode;
            x: number;
            y: number;
            offset: number;
            moved: boolean;
          }
        | undefined;
      let suppressClick: HTMLElement | undefined;

      const clear = () => {
        const previous = drag;
        drag = undefined;
        if (previous?.handle.hasPointerCapture(previous.pointer))
          previous.handle.releasePointerCapture(previous.pointer);
      };

      return Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener(
            "pointerdown",
            (event) => {
              suppressClick = undefined;
              if (
                drag ||
                !event.isPrimary ||
                event.button !== 0 ||
                (event.pointerType !== "touch" &&
                  event.pointerType !== "pen") ||
                !(event.target instanceof Element)
              )
                return;
              const handle =
                event.target.closest<HTMLElement>("[data-time-drag]");
              const grid = handle?.closest<HTMLElement>(".timeline-grid");
              const block = handle?.closest<HTMLElement>("[data-time-block]");
              const mode = Schema.decodeUnknownOption(TimelineEditMode)(
                handle?.dataset.timeDrag,
              );
              const id = block?.dataset.timeBlock;
              if (!handle || !grid || !block || !id || mode._tag === "None")
                return;
              drag = {
                pointer: event.pointerId,
                handle,
                grid,
                id,
                mode: mode.value,
                x: event.clientX,
                y: event.clientY,
                offset:
                  mode.value === "move"
                    ? event.clientY - block.getBoundingClientRect().top
                    : 0,
                moved: false,
              };
            },
            { signal },
          );
          node.addEventListener(
            "pointermove",
            (event) => {
              if (!drag || drag.pointer !== event.pointerId || drag.moved)
                return;
              if (
                Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5
              )
                return;
              drag.moved = true;
              drag.handle.setPointerCapture(event.pointerId);
            },
            { signal },
          );
          node.addEventListener(
            "pointerup",
            (event) => {
              if (!drag || drag.pointer !== event.pointerId) return;
              const { handle, grid, mode, id, moved, offset } = drag;
              clear();
              if (!moved) return;
              suppressClick = handle;
              const target =
                mode === "move"
                  ? node.ownerDocument
                      .elementFromPoint(event.clientX, event.clientY)
                      ?.closest<HTMLElement>(".timeline-grid")
                  : grid;
              const day = target?.dataset.timelineDay;
              if (!target || !day || !node.contains(target)) return;
              const bounds = target.getBoundingClientRect();
              if (bounds.height <= 0) return;
              Queue.offerUnsafe(queue, {
                id,
                mode,
                day,
                y: event.clientY - bounds.top,
                height: bounds.height,
                offset,
              });
            },
            { signal },
          );
          const cancel = (event: PointerEvent) => {
            if (drag?.pointer === event.pointerId) clear();
          };
          node.addEventListener("pointercancel", cancel, { signal });
          node.addEventListener("lostpointercapture", cancel, { signal });
          // Run before Effect UI's delegated click handler so a drag does not open the editor.
          node.ownerDocument.defaultView?.addEventListener(
            "click",
            (event) => {
              if (
                !suppressClick ||
                event.detail === 0 ||
                !(event.target instanceof Node) ||
                !suppressClick.contains(event.target)
              )
                return;
              suppressClick = undefined;
              event.preventDefault();
              event.stopPropagation();
            },
            { capture: true, signal },
          );
        }),
        () =>
          Effect.sync(() => {
            controller.abort();
            clear();
          }),
      );
    }),
);
