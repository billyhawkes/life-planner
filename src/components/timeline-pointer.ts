import { Mount } from "effect/ui";
import { Effect, Queue, Schema, Stream } from "effect";
import { plannerLocalDateTime } from "@/lib/planner-date";
import { HabitDate } from "@/services/habits/schema";
import { adjustedTimes, timelineStep } from "@/services/timeline/adjustment";
import { dayRange } from "@/services/timeline/helpers";

const gridSelector = "[data-timeline-day]";
export const timelineBlockSurface =
  "absolute inset-x-[0.3rem] overflow-hidden rounded-[0.35rem] bg-[color-mix(in_srgb,var(--block-color)_13%,var(--card))] before:pointer-events-none before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-[color:var(--block-color)] before:content-['']";
const decodeDay = Schema.decodeUnknownOption(HabitDate);
const PointerBlock = Schema.Struct({
  id: Schema.NonEmptyString,
  mode: Schema.Literals(["move", "start", "end"]),
  start: Schema.NumberFromString,
  end: Schema.NumberFromString,
}).annotate({ identifier: "TimelinePointerBlock" });
const decodeBlock = Schema.decodeUnknownOption(PointerBlock);

type PointerDrop = { id: string; start: number; end: number };

export const TrackTimelinePointer = Mount.makeStream(
  "TrackTimelinePointer",
  { args: { timeZone: Schema.String } },
  (node: HTMLElement, { timeZone }) =>
    Stream.callback<PointerDrop>((queue) => {
      const document = node.ownerDocument;
      const controller = new AbortController();
      const { signal } = controller;
      const preview = document.createElement("div");
      preview.className = `${timelineBlockSurface} pointer-events-none z-5 min-h-5 ps-3 pe-[0.4rem] py-[0.15rem] text-xs font-medium text-ellipsis whitespace-nowrap text-foreground shadow-sm`;
      preview.setAttribute("aria-hidden", "true");
      preview.setAttribute("data-timeline-preview", "");

      let drag:
        | {
            pointer: number;
            handle: HTMLElement;
            source: HTMLElement;
            grid: HTMLElement;
            block: typeof PointerBlock.Type;
            x: number;
            y: number;
            offset: number;
            moved: boolean;
          }
        | undefined;
      let suppressClick: HTMLElement | undefined;
      let finishPending: (() => void) | undefined;

      const releasePointer = () => {
        const previous = drag;
        drag = undefined;
        if (previous?.handle.hasPointerCapture(previous.pointer))
          previous.handle.releasePointerCapture(previous.pointer);
      };

      const clear = () => {
        drag?.source.removeAttribute("data-time-dragging");
        releasePointer();
        preview.remove();
      };

      const handoff = (
        drop: PointerDrop,
        grid: HTMLElement,
        source: HTMLElement,
      ) => {
        // Keep the snapped preview visible until the replacement block is in the DOM.
        let saving = false;
        source.setAttribute("data-time-dragging", "pending");
        preview.setAttribute("data-timeline-preview", "pending");
        releasePointer();
        const finish = () => {
          observer.disconnect();
          finishPending = undefined;
          source.removeAttribute("data-time-dragging");
          preview.remove();
          preview.setAttribute("data-timeline-preview", "");
        };
        const observer = new MutationObserver(() => {
          const rendered = Array.from(
            grid.querySelectorAll<HTMLElement>("[data-time-block]"),
          ).some(
            ({ dataset }) =>
              dataset.timeBlock === drop.id &&
              dataset.timeStart === String(drop.start) &&
              dataset.timeEnd === String(drop.end),
          );
          const busy = node.hasAttribute("data-timeline-busy");
          if (rendered || !node.contains(grid) || (saving && !busy)) {
            finish();
          } else {
            saving ||= busy;
          }
        });
        finishPending = finish;
        observer.observe(node, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: [
            "data-time-start",
            "data-time-end",
            "data-timeline-busy",
          ],
        });
        Queue.offerUnsafe(queue, drop);
      };

      const updatePreview = (): PointerDrop | undefined => {
        if (!drag?.moved) return;
        const { block, grid: sourceGrid, x, y, offset } = drag;
        const grid =
          block.mode === "move"
            ? document
                .elementFromPoint(x, y)
                ?.closest<HTMLElement>(gridSelector)
            : sourceGrid;
        const day = decodeDay(grid?.dataset.timelineDay);
        if (!grid || !node.contains(grid) || day._tag === "None") {
          preview.remove();
          return;
        }
        const { start, end } = dayRange(day.value, timeZone);
        const bounds = grid.getBoundingClientRect();
        if (bounds.height <= 0) return;
        const target = Math.max(
          start,
          Math.min(
            end - (block.mode === "move" ? timelineStep : 0),
            start + ((y - bounds.top - offset) / bounds.height) * (end - start),
          ),
        );
        const [nextStart, nextEnd] = adjustedTimes(
          block.start,
          block.end,
          block.mode,
          target,
          start,
        );
        const position = (time: number) =>
          ((Math.max(start, Math.min(end, time)) - start) / (end - start)) *
          100;
        preview.style.top = `${position(nextStart)}%`;
        preview.style.height = `${position(nextEnd) - position(nextStart)}%`;
        const clock = (time: number) =>
          plannerLocalDateTime(time, timeZone).slice(11);
        preview.textContent = `${clock(nextStart)} – ${clock(nextEnd)}`;
        if (preview.parentElement !== grid) grid.append(preview);
        return { id: block.id, start: nextStart, end: nextEnd };
      };

      return Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener(
            "pointerdown",
            (event) => {
              suppressClick = undefined;
              if (
                drag ||
                finishPending ||
                !event.isPrimary ||
                event.button !== 0 ||
                !(event.target instanceof Element)
              )
                return;
              const handle =
                event.target.closest<HTMLElement>("[data-time-drag]");
              const source = handle?.closest<HTMLElement>("[data-time-block]");
              const grid = source?.closest<HTMLElement>(gridSelector);
              const block = decodeBlock({
                id: source?.dataset.timeBlock,
                mode: handle?.dataset.timeDrag,
                start: source?.dataset.timeStart,
                end: source?.dataset.timeEnd,
              });
              if (!handle || !source || !grid || block._tag === "None") return;
              const bounds = source.getBoundingClientRect();
              drag = {
                pointer: event.pointerId,
                handle,
                source,
                grid,
                block: block.value,
                x: event.clientX,
                y: event.clientY,
                offset:
                  event.clientY -
                  (block.value.mode === "end" ? bounds.bottom : bounds.top),
                moved: false,
              };
            },
            { signal },
          );
          document.addEventListener(
            "pointermove",
            (event) => {
              if (!drag || drag.pointer !== event.pointerId) return;
              if (!drag.moved) {
                if (
                  Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5
                )
                  return;
                drag.moved = true;
                drag.handle.setPointerCapture(event.pointerId);
                drag.source.setAttribute("data-time-dragging", "");
                preview.style.setProperty(
                  "--block-color",
                  drag.source.style.getPropertyValue("--block-color"),
                );
              }
              drag.x = event.clientX;
              drag.y = event.clientY;
              updatePreview();
            },
            { signal },
          );
          document.addEventListener(
            "pointerup",
            (event) => {
              if (!drag || drag.pointer !== event.pointerId) return;
              if (drag.moved) {
                suppressClick = drag.handle;
                drag.x = event.clientX;
                drag.y = event.clientY;
                const { source, block } = drag;
                const drop = updatePreview();
                const grid = preview.parentElement;
                if (
                  drop &&
                  grid &&
                  !node.hasAttribute("data-timeline-busy") &&
                  (drop.start !== block.start || drop.end !== block.end)
                ) {
                  handoff(drop, grid, source);
                  return;
                }
              }
              clear();
            },
            { signal },
          );
          const cancel = (event: PointerEvent) => {
            if (drag?.pointer === event.pointerId) clear();
          };
          node.addEventListener("pointercancel", cancel, { signal });
          node.addEventListener("lostpointercapture", cancel, { signal });
          document.defaultView?.addEventListener("blur", clear, { signal });
          document.defaultView?.addEventListener("scroll", updatePreview, {
            capture: true,
            signal,
          });
          document.addEventListener(
            "keydown",
            (event) => {
              if (event.key !== "Escape" || !drag?.moved) return;
              suppressClick = drag.handle;
              clear();
              event.preventDefault();
              event.stopPropagation();
            },
            { capture: true, signal },
          );
          // Run before Effect UI's delegated click handler.
          document.defaultView?.addEventListener(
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
            finishPending?.();
            clear();
          }),
      );
    }),
);
