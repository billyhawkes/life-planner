import { expect, test } from "@playwright/test";

test("recovers from a failed planner request without reloading the page", async ({
  page,
}) => {
  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  await page.route(
    /\/api\/planner\?/,
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );

  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Could not load the planner.",
  );
  const navigationsBeforeRetry = navigations;
  const response = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/planner" && response.ok(),
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await response;
  await expect(
    page.getByRole("heading", { name: "Personal goals" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(navigations).toBe(navigationsBeforeRetry);
});

test.describe("timeline timezone", () => {
  test.use({ timezoneId: "UTC" });

  test("shows and edits late-evening blocks on the planner day", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-09-01T01:15:00Z"));
    await page.route(/\/api\/planner\?/, (route) =>
      route.fulfill({
        json: {
          days: [],
          tasks: [],
          goals: [],
          overview: null,
          labels: [
            {
              id: "focus",
              name: "Focus",
              goalType: "minimum",
              goalMinutes: 60,
              weeklyGoalMinutes: 300,
              color: "#15803d",
            },
          ],
          blocks: [
            {
              id: "block",
              labelId: "focus",
              notes: "Evening work",
              startTime: "2026-09-01T00:30:00.000Z",
              endTime: "2026-09-01T01:00:00.000Z",
            },
          ],
        },
      }),
    );
    await page.goto("/today");
    const grid = page.getByRole("region", {
      name: "Daily time grid for 2026-08-31",
    });
    await grid
      .getByRole("button", { name: /Edit Evening work: 20:30 – 21:00/ })
      .click();
    await expect(page.getByLabel("Start", { exact: true })).toHaveValue(
      "2026-08-31T20:30",
    );
    await expect(
      page.getByLabel("End (empty if running)", { exact: true }),
    ).toHaveValue("2026-08-31T21:00");
  });
});
