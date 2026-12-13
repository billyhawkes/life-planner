import { Redacted } from "effect";
import type { Html } from "effect/ui/html";
import { FileInput } from "@krak-stack/registry/file-input/html";
import { Loading } from "@krak-stack/registry/loading/html";

export const MenuView = <Msg>(
  h: Html.H<Msg>,
  { busy, onImport }: { busy: boolean; onImport: (file: File) => Msg },
) =>
  h.section.class("grid gap-2").children(
    h.h2.children("Import Apple Health"),
    busy
      ? Loading(h, { props: { variant: "inline", label: "Importing…" } })
      : FileInput(h, {
          props: {
            id: "health-archive",
            name: "archive",
            title: "Apple Health archive",
            accept: ".zip",
            messages: {
              en: {
                chooseFile: "Choose ZIP",
                unsupportedType: "Choose an Apple Health export ZIP.",
              },
            },
          },
          onEmit: (event) =>
            event._tag === "Change"
              ? onImport(Redacted.value(event.file))
              : undefined,
        }),
  );
