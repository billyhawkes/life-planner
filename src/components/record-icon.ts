import type { Html } from "effect/ui/html";
import type { HabitIcon } from "@/services/habits/schema";

const paths: Record<
  | typeof HabitIcon.Type
  | "calendar"
  | "clock"
  | "close"
  | "edit"
  | "inbox"
  | "previous"
  | "next"
  | "play"
  | "stop"
  | "plus",
  string
> = {
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z",
  previous: "M19 12H5m7-7-7 7 7 7",
  next: "M5 12h14m-7-7 7 7-7 7",
  plus: "M12 5v14M5 12h14",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  close: "m6 6 12 12M18 6 6 18",
  play: "M8 5l12 7-12 7z",
  stop: "M6 6h12v12H6z",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2l3-8h14l3 8v7H2v-7",
  "circle-check": "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 12l2 2 4-4",
  "book-open":
    "M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
  droplet:
    "M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z",
  "person-standing":
    "M13 5a1 1 0 1 1-2 0 1 1 0 1 1 2 0M9 20l3-6 3 6M6 8l6 2 6-2M12 10v4",
  footprints:
    "M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4",
  music:
    "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  activity:
    "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2",
  dumbbell:
    "M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.829-2.829l-2.829-2.829a2 2 0 0 0-2.829 2.829l-1.768-1.768a2 2 0 1 0-2.829 2.829zM5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.768a2 2 0 0 0-2.829 2.829zM9.6 14.4l4.8-4.8M2.5 21.5l1.4-1.4m16.2-16.2 1.4-1.4",
  salad:
    "M7 21h10M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9ZM11.38 9A3.99 3.99 0 0 0 4 10m8-1 5-5m-4 8 4-4m2 4 2-2",
  pill: "M10.5 20.5l10-10a4.95 4.95 0 0 0-7-7l-10 10a4.95 4.95 0 0 0 7 7ZM8.5 8.5l7 7",
  pencil:
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4",
  sprout:
    "M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4c0 2-1 3-1 5a5 5 0 0 0-4-5M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4M5 21h14m-7-8v8",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42",
};

export const RecordIcon = <Msg>(h: Html.H<Msg>, icon: keyof typeof paths) =>
  h.svg
    .attrs({
      width: "18",
      height: "18",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .children(h.path.attr("d", paths[icon]));
