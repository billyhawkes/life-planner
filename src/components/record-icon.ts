import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bug,
  Calendar,
  CircleCheck,
  Clock,
  Droplet,
  Dumbbell,
  FolderOpen,
  Footprints,
  Inbox,
  Music,
  Pencil,
  PencilLine,
  PersonStanding,
  Pill,
  Play,
  Plus,
  Salad,
  Sparkles,
  Sprout,
  Square,
  Sun,
  TrendingUp,
  Wrench,
  X,
} from "@krak-stack/registry/lucide-effect";
import * as lucide from "@krak-stack/registry/lucide-effect";
import type { Html } from "effect/ui/html";

export const taskTypeIcons = {
  feature: Sparkles,
  bug: Bug,
  chore: Wrench,
  improvement: TrendingUp,
};

const icons = {
  activity: Activity,
  "book-open": BookOpen,
  calendar: Calendar,
  "circle-check": CircleCheck,
  clock: Clock,
  close: X,
  droplet: Droplet,
  dumbbell: Dumbbell,
  edit: PencilLine,
  footprints: Footprints,
  "folder-open": FolderOpen,
  inbox: Inbox,
  music: Music,
  next: ArrowRight,
  pencil: Pencil,
  "person-standing": PersonStanding,
  pill: Pill,
  play: Play,
  plus: Plus,
  previous: ArrowLeft,
  salad: Salad,
  sprout: Sprout,
  stop: Square,
  sun: Sun,
};

export const RecordIcon = <Msg>(h: Html.H<Msg>, icon: keyof typeof icons) =>
  icons[icon](h, { size: 18, strokeWidth: 1.7 });

const { createLucideIcon: _createLucideIcon, ...lucideRenderers } = lucide;
const lucideIcons = new Map(Object.entries(lucideRenderers).map(([name, icon]) => [name.toLowerCase(), icon]));

export const localLucideIcon = (icon: string) => lucideIcons.get(icon.replaceAll("-", ""));

export const LucideIconView = <Msg>(h: Html.H<Msg>, icon: string) => {
  const local = localLucideIcon(icon);
  return local
    ? local(h, { size: 18, strokeWidth: 1.7 })
    : h.img.class("size-4.5 shrink-0 dark:invert").attrs({
        src: `https://api.iconify.design/lucide/${encodeURIComponent(icon)}.svg`,
        alt: "",
        "aria-hidden": "true",
        loading: "lazy",
      });
};
