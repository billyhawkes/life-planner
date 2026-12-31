import { it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { BudgetTransaction } from "@/services/budgets/schema";
import { budgetTable } from "./table";

const Transactions = Html.component({
  name: "TransactionsTest",
  props: Schema.Struct({ rows: Schema.Array(BudgetTransaction) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({ init: () => null, update: {}, view: (h) => budgetTable(h, h.props.rows) });

it.effect("groups transactions by type, account, and every assigned category", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Transactions, { rows: [
      {
        id: "purchase", date: "2026-11-08", description: "Software purchase", cents: -100,
        type: "expense", account: "Credit card", accountLogoAssetId: null, categories: ["Software", "Subscription"],
      },
      {
        id: "deposit", date: "2026-11-09", description: "Deposit", cents: 100,
        type: "income", account: "Savings", accountLogoAssetId: null, categories: [],
      },
    ] });
    const button = (name: string) => HtmlLocator.role("button", { name });
    const groupBy = (name: string) => Effect.gen(function* () {
      yield* play.click(button("View"));
      yield* play.click(Locator.inside(
        HtmlLocator.role("group", { name: "Grouping" }),
        HtmlLocator.role("menuitemcheckbox", { name }),
      ));
      yield* play.press("Escape");
    });

    yield* groupBy("Type");
    yield* play.expect(button("Income")).toExist();
    yield* play.expect(button("Expense")).toExist();
    yield* play.click(button("Expense"));
    yield* play.expect(HtmlLocator.role("cell", { name: "Software purchase" })).toBeAbsent();
    yield* groupBy("Type");

    yield* groupBy("Account");
    yield* play.expect(button("Credit card")).toExist();
    yield* play.expect(button("Savings")).toExist();
    yield* groupBy("Account");

    yield* groupBy("Category");
    yield* play.expect(button("Software")).toExist();
    yield* play.expect(button("Subscription")).toExist();
    yield* play.expect(button("Uncategorized")).toExist();
    yield* play.expect(HtmlLocator.role("cell", { name: "Software purchase" })).toHaveCount(2);
  }).pipe(Effect.provide(TestHost.layer())),
);
