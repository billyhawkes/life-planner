import html from "../../index.html?raw";
import { describe, expect } from "@effect/vitest";

import { afterEach, test, vi } from "vitest";

const head = html.split('<script type="module"')[0];
const bootstrap = head.match(/<script>([\s\S]*?)<\/script>/)?.[1];

describe("theme before the app loads", () => {
  afterEach(() => vi.unstubAllGlobals());
  test.each([
    { saved: "dark", systemDark: false, expected: true },
    { saved: "light", systemDark: true, expected: false },
    { saved: "system", systemDark: true, expected: true },
    { saved: null, systemDark: false, expected: false },
    { saved: "invalid", systemDark: true, expected: true },
    { saved: undefined, systemDark: true, expected: true },
  ])(
    "applies dark=$expected for $saved (system dark=$systemDark)",
    async ({ saved, systemDark, expected }) => {
      expect(bootstrap).toBeDefined();
      const classes = new Set<string>();
      const themeColor = { content: "" };
      const browser = {
        localStorage: {
          getItem: (key: string) => {
            expect(key).toBe("life-planner-theme");
            if (saved === undefined) throw new Error("Storage unavailable");
            return saved;
          },
        },
        matchMedia: (query: string) => {
          expect(query).toBe("(prefers-color-scheme: dark)");
          return { matches: systemDark };
        },
        document: {
          querySelector: (selector: string) => {
            expect(selector).toBe('meta[name="theme-color"]');
            return themeColor;
          },
          documentElement: {
            classList: {
              toggle: (name: string, enabled: boolean) =>
                enabled ? classes.add(name) : classes.delete(name),
            },
          },
        },
      };
      for (const [name, value] of Object.entries(browser))
        vi.stubGlobal(name, value);
      // Each page load executes the inline script once, without module caching.
      await import(
        /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(bootstrap ?? "")}#${crypto.randomUUID()}`
      );
      expect(classes.has("dark")).toBe(expected);
      expect(themeColor.content).toBe(expected ? "#0c0c0d" : "#ffffff");
    },
  );
});
