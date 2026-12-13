import type { Html } from "effect/ui/html";
import { FileDrop } from "effect/ui/kit";
import {
  FileDropHint,
  FileDropTitle,
  FileDropTrigger,
  FileDropZone,
} from "@/components/effectcn/file-drop";

export const MenuView = <Msg>(
  h: Html.H<Msg>,
  {
    busy,
    onImport,
    onRejected,
  }: {
    busy: boolean;
    onImport: (file: File) => Msg;
    onRejected: () => Msg;
  },
) =>
  FileDrop(h, {
    props: { accept: [".zip"], disabled: busy },
    onEmit: {
      Picked: ({ files }) => (files[0] ? onImport(files[0]) : onRejected()),
      Rejected: onRejected,
    },
    view: (fileDrop) =>
      FileDropZone(h, fileDrop, { class: "planner-drop" }).children(
        FileDropTitle(h).children("Import Apple Health"),
        FileDropHint(h).children(
          "Drop an Apple Health export ZIP here or choose a file.",
        ),
        FileDropTrigger(h, fileDrop).children(
          busy ? "Importing…" : "Choose ZIP",
        ),
      ),
  });
