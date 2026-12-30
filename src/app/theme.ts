import { Effect, Option, Schema, Stream } from "effect";
import { Component, Mount } from "effect/ui";
import { themes } from "@krak-stack/registry/theme-switcher/html";

export const PlannerTheme = Schema.Literals(themes).annotate({
  identifier: "PlannerTheme",
});

const storageKey = "life-planner-theme";

export const readTheme = (window: Window): typeof PlannerTheme.Type => {
  try {
    return Option.getOrElse(
      Schema.decodeUnknownOption(PlannerTheme)(
        window.localStorage.getItem(storageKey),
      ),
      () => "system",
    );
  } catch {
    return "system";
  }
};

export const ApplyTheme = Mount.make(
  "ApplyPlannerTheme",
  { args: { theme: PlannerTheme } },
  (node: HTMLElement, initial, changes) =>
    Effect.scoped(
      Effect.gen(function* () {
        const document = node.ownerDocument;
        const window = document.defaultView;
        if (!window) return;
        const preference = window.matchMedia("(prefers-color-scheme: dark)");
        const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
        let theme = initial.theme;
        const apply = () => {
          const dark = theme === "dark" || (theme === "system" && preference.matches);
          document.documentElement.classList.toggle("dark", dark);
          if (themeColor) themeColor.content = dark ? "#0c0c0d" : "#ffffff";
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            apply();
            preference.addEventListener("change", apply);
          }),
          () =>
            Effect.sync(() => preference.removeEventListener("change", apply)),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            theme = next.theme;
            apply();
            try {
              window.localStorage.setItem(storageKey, theme);
            } catch {
              // Theme changes still work when browser storage is unavailable.
            }
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop)),
);
