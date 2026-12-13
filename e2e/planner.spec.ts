import { expect, test } from "@playwright/test";

test("shows a single Create button in the shared header", async ({ page }) => {
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [],
        blocks: [],
      },
    }),
  );

  for (const path of ["/", "/today", "/calendar", "/week?week=2026-08-19"]) {
    await page.goto(path);
    const headerCreate = page
      .locator("header")
      .getByRole("button", { name: "Create", exact: true });
    await expect(headerCreate).toBeVisible();
    await expect(headerCreate).toHaveText("Create");
    await expect(
      page.getByRole("button", { name: /^Create(?: on .+)?$/ }),
    ).toHaveCount(1);
  }

  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Task", exact: true }).click();
  await expect(page.getByLabel("Scheduled date")).toHaveValue("2026-08-19");
});

test("confirms deletion from a row or the editor and lets users retry a failure", async ({
  page,
}) => {
  let deleted = false;
  let attempts = 0;
  const task = {
    id: "draft",
    title: "Draft agenda",
    notes: "",
    date: null,
    completed: false,
  };
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: deleted ? [] : [task],
        goals: [],
        overview: null,
        labels: [],
        blocks: [],
      },
    }),
  );
  await page.route("**/api/tasks/draft", (route) => {
    if (++attempts === 1) return route.fulfill({ status: 500 });
    deleted = true;
    return route.fulfill({ status: 204 });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Delete task: Draft agenda" }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete this item?",
  });
  await expect(
    confirmation.getByRole("button", { name: "Cancel" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  expect(attempts).toBe(0);

  const taskButton = page.getByRole("button", {
    name: "Draft agenda",
    exact: true,
  });
  await taskButton.click();
  const editor = page.getByRole("dialog", { name: "Edit task" });
  await editor.getByRole("button", { name: "Delete", exact: true }).click();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = confirmation.getByRole("button", {
    name: "Delete permanently",
  });
  await confirm.click();
  await expect(confirmation.getByRole("alert")).toContainText(
    "Please try again.",
  );
  await confirm.click();
  await expect(confirmation).toBeHidden();
  await expect(taskButton).toBeHidden();
  expect(attempts).toBe(2);
});

test("validates Apple Health ZIPs and restores the picker after import", async ({
  page,
}) => {
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [],
        blocks: [],
      },
    }),
  );
  const importFinished = Promise.withResolvers<void>();
  await page.route("**/api/workouts/archive", async (route) => {
    await importFinished.promise;
    await route.fulfill({ json: { imported: 2, plansReplaced: 0 } });
  });

  await page.goto("/menu");
  const picker = page.getByLabel("Choose ZIP", { exact: true });
  await picker.setInputFiles({
    name: "not-an-archive.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("wrong format"),
  });
  await expect(page.getByRole("alert")).toHaveText(
    "Choose an Apple Health export ZIP.",
  );
  await picker.setInputFiles({
    name: "export.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("mock archive"),
  });
  try {
    await expect(page.getByRole("status")).toHaveText("Importing…");
    await expect(picker).toBeHidden();
  } finally {
    importFinished.resolve();
  }
  await expect(page.getByRole("status")).toHaveText(
    "Imported 2 workouts; replaced 0 plans.",
  );
  await expect(picker).toBeVisible();
});

test("saves a time goal's color and target type and shows them on reopen", async ({
  page,
}) => {
  let goal = {
    id: "focus",
    name: "Focus",
    goalType: "minimum",
    goalMinutes: 60,
    weeklyGoalMinutes: 300,
    color: "#15803d",
  };
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [goal],
        blocks: [],
      },
    }),
  );
  await page.route("**/api/timeline/labels/focus", (route) => {
    goal = { ...goal, ...route.request().postDataJSON() };
    return route.fulfill({ status: 204 });
  });

  await page.goto("/");
  const open = page.getByRole("button", { name: "Focus", exact: true });
  await open.click();
  const editor = page.getByRole("dialog", { name: "Edit time goal" });
  const color = editor.getByRole("textbox", { name: "Color", exact: true });
  const target = editor.getByRole("combobox", { name: "Target type" });
  await expect(color).toHaveValue(/#15803d/i);
  await expect(target).toHaveText("Minimum");
  await color.fill("#123456");
  await editor.getByLabel("Daily target (minutes)", { exact: true }).fill("75");
  await target.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Maximum" })).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(target).toHaveText("Maximum");

  const request = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" &&
      request.url().endsWith("/api/timeline/labels/focus"),
  );
  await editor.getByRole("button", { name: "Save" }).click();
  expect((await request).postDataJSON()).toMatchObject({
    color: "#123456",
    goalType: "maximum",
    goalMinutes: 75,
    weeklyGoalMinutes: 300,
  });
  await expect(editor).toBeHidden();
  await open.click();
  await expect(color).toHaveValue("#123456");
  await expect(target).toHaveText("Maximum");
});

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
