import { it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { AccountsTable } from "./accounts-table";

it.layer(TestHost.layer())("Accounts table", (it) => {
  it.effect("shows account logos and falls back to an icon when a logo is missing or fails", () =>
    Effect.gen(function* () {
      const logoAssetId = "057160a6-fb9f-4f63-aa50-cf49c0a174a7";
      const play = yield* HtmlPlay.make(AccountsTable, {
        rows: [
          { id: "49b39a22-d642-4fba-8856-ef311c454180", name: "Credit card", notes: null, url: null, logoAssetId },
          { id: "5beec2c8-96f9-427c-bc62-f2378ea17182", name: "Savings", notes: null, url: null, logoAssetId: null },
        ],
        loading: false,
      });
      const card = HtmlLocator.role("cell", { name: "Credit card" });
      const savings = HtmlLocator.role("cell", { name: "Savings" });
      const cardLogo = Locator.inside(card, Locator.tag("img"));
      yield* play.expect(cardLogo).toHaveAttribute("src", `/api/assets/${logoAssetId}/file`);
      yield* play.expect(Locator.inside(savings, Locator.tag("svg"))).toExist();
      yield* play.expect(Locator.inside(savings, Locator.tag("img"))).toBeAbsent();
      yield* play.fire(cardLogo, "error");
      yield* play.expect(cardLogo).toBeAbsent();
      yield* play.expect(Locator.inside(card, Locator.tag("svg"))).toExist();
    }),
  );

  it.effect("renders saved URLs as links without turning notes or empty cells into links", () =>
    Effect.gen(function* () {
      const url = "https://example.com/statements";
      const notes = "https://example.com/note";
      const play = yield* HtmlPlay.make(AccountsTable, {
        rows: [
          { id: "49b39a22-d642-4fba-8856-ef311c454180", name: "Credit card", notes, url, logoAssetId: null },
          { id: "5beec2c8-96f9-427c-bc62-f2378ea17182", name: "Savings", notes: null, url: null, logoAssetId: null },
        ],
        loading: false,
      });
      const table = HtmlLocator.role("table", { name: "Accounts" });
      const link = Locator.inside(table, HtmlLocator.role("link", { name: url }));
      yield* play.expect(link).toHaveAttribute("href", url);
      yield* play.expect(link).toHaveAttribute("target", "_blank");
      yield* play.expect(Locator.inside(table, HtmlLocator.role("link", { name: notes }))).toBeAbsent();
      yield* play.expect(Locator.inside(table, HtmlLocator.role("link"))).toHaveCount(1);
    }),
  );
});
