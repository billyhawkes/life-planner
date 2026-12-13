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
  const remove = editor.getByRole("button", { name: "Delete", exact: true });
  const cancel = editor.getByRole("button", { name: "Cancel", exact: true });
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await expect
    .poll(async () => {
      const [left, middle, right] = await Promise.all([
        remove.boundingBox(),
        cancel.boundingBox(),
        save.boundingBox(),
      ]);
      return (
        !!left &&
        !!middle &&
        !!right &&
        Math.abs(left.y - middle.y) < 1 &&
        Math.abs(middle.y - right.y) < 1 &&
        left.x < middle.x &&
        middle.x < right.x
      );
    })
    .toBe(true);
  await remove.click();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toBeVisible();
  await remove.click();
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

test("tasks and personal goals use the same row hover", async ({ page }) => {
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [
          {
            id: "draft",
            title: "Draft agenda",
            notes: "",
            date: null,
            completed: false,
          },
        ],
        goals: [
          { id: "reading", title: "Read a book", notes: "", status: "active" },
        ],
        overview: null,
        labels: [],
        blocks: [],
      },
    }),
  );
  await page.goto("/");
  const task = page.getByRole("button", { name: "Draft agenda", exact: true });
  const goal = page.getByRole("button", { name: "Read a book", exact: true });
  const taskRow = page.getByRole("listitem").filter({ has: task });
  const goalRow = page.getByRole("listitem").filter({ has: goal });
  const clear = "rgba(0, 0, 0, 0)";
  await expect(task).toHaveCSS("background-color", clear);
  await expect(goal).toHaveCSS("background-color", clear);
  await expect(taskRow).toHaveCSS("background-color", clear);
  await task.hover();
  await expect(taskRow).not.toHaveCSS("background-color", clear);
  const hover = await taskRow.evaluate(
    (row) => getComputedStyle(row).backgroundColor,
  );
  await goal.hover();
  await expect(taskRow).toHaveCSS("background-color", clear);
  await expect(goalRow).toHaveCSS("background-color", hover);
  await page
    .getByRole("region", { name: "Personal goals" })
    .getByRole("button", { name: "Add personal goal" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Add personal goal" }),
  ).toBeVisible();
});

test("adds tasks from the Today and Inbox empty states", async ({ page }) => {
  const day = "2026-08-19";
  const saved: Array<{
    id: string;
    title: string;
    notes: string;
    date: string | null;
    completed: boolean;
  }> = [];
  await page.route(/\/api\/planner\?/, (route) => {
    const scheduled = saved.filter((task) => task.date === day);
    return route.fulfill({
      json: {
        days: scheduled.length
          ? [{ date: day, tasks: scheduled, workouts: [], habits: [] }]
          : [],
        tasks: saved,
        goals: [],
        overview: null,
        labels: [],
        blocks: [],
      },
    });
  });
  await page.route("**/api/tasks", (route) => {
    const { title, date } = route.request().postDataJSON();
    const task = {
      id: `task-${saved.length}`,
      title,
      date,
      notes: "",
      completed: false,
    };
    saved.push(task);
    return route.fulfill({ json: task });
  });

  for (const { path, name, empty, title, date } of [
    {
      path: `/today?day=${day}`,
      name: "Tasks",
      empty: "No tasks scheduled",
      title: "Plan tomorrow",
      date: day,
    },
    {
      path: "/",
      name: "Inbox",
      empty: "Your inbox is empty",
      title: "Draft agenda",
      date: null,
    },
  ]) {
    await page.goto(path);
    const panel = page.getByRole("region", { name, exact: true });
    await expect(panel.getByText(empty)).toBeVisible();
    await panel.getByRole("button", { name: "Add task" }).click();
    const editor = page.getByRole("dialog", { name: "Add task" });
    await expect(editor.getByLabel("Scheduled date")).toHaveValue(date ?? "");
    await editor.getByRole("textbox", { name: "Title" }).fill(title);
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toBeHidden();
    await expect(
      panel.getByRole("button", { name: title, exact: true }),
    ).toBeVisible();
    await expect(panel.getByText(empty)).toBeHidden();
    await expect(panel.getByRole("button", { name: "Add task" })).toBeVisible();
    expect(saved.at(-1)).toMatchObject({ title, date });
  }
});

test("opens goal editors from the empty states", async ({ page }) => {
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

  await page.goto("/");
  await expect(page.getByText("No personal goals yet")).toBeVisible();
  await page.getByRole("button", { name: "Add personal goal" }).click();
  const personal = page.getByRole("dialog", { name: "Add personal goal" });
  await expect(personal.getByRole("textbox", { name: "Title" })).toBeVisible();
  await personal.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("No time goals yet")).toBeVisible();

  await page.goto("/week");
  await expect(page.getByText("No time goals yet")).toBeVisible();
  await page.getByRole("button", { name: "Add time goal" }).click();
  const time = page.getByRole("dialog", { name: "Add time goal" });
  await expect(
    time.getByLabel("Weekly target (minutes)", { exact: true }),
  ).toHaveValue("0");
});

test("prefills the viewed date from the day and week panel actions", async ({
  page,
}) => {
  const day = "2026-08-17";
  await page.clock.setFixedTime(new Date(`${day}T16:00:00Z`));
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
          {
            id: "routine",
            name: "Daily routine",
            goalType: "minimum",
            goalMinutes: 30,
            weeklyGoalMinutes: 0,
            color: "#15803d",
          },
        ],
        blocks: [],
      },
    }),
  );

  await page.goto(`/today?day=${day}`);
  for (const [panel, name, field, value] of [
    ["Habits", "Add habit", "Start date", day],
    ["Workouts", "Add workout", "Start", `${day}T08:00`],
  ]) {
    await page
      .getByRole("region", { name: panel })
      .getByRole("button", { name })
      .click();
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog.getByLabel(field, { exact: true })).toHaveValue(value);
    await dialog.getByRole("button", { name: "Cancel" }).click();
  }
  for (const path of [`/today?day=${day}`, `/week?week=${day}`]) {
    await page.goto(path);
    await page.getByRole("button", { name: "Add time", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add time block" });
    await expect(dialog.getByLabel("Start", { exact: true })).toHaveValue(
      `${day}T09:00`,
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
  }
  const goals = page.getByRole("region", { name: "Time goals" });
  await expect(goals.getByRole("progressbar")).toHaveCount(2);
  await expect(
    goals.getByRole("progressbar", { name: "Focus weekly goal" }),
  ).toBeVisible();
  await expect(
    goals.getByRole("progressbar", { name: "Daily routine daily goal" }),
  ).toHaveAttribute("aria-valuemax", "30");
  await goals.getByRole("button", { name: "Add time goal" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add time goal" }),
  ).toBeVisible();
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
  await page.clock.setFixedTime(new Date("2026-08-19T17:00:00Z"));
  let goal = {
    id: "focus",
    name: "Focus",
    goalType: "minimum",
    goalMinutes: 60,
    weeklyGoalMinutes: 300,
    color: "#15803d",
    archived: false,
  };
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [goal],
        blocks: [
          {
            id: "focus-session",
            labelId: goal.id,
            notes: "",
            startTime: "2026-08-19T14:00:00Z",
            endTime: "2026-08-19T16:00:00Z",
          },
        ],
      },
    }),
  );
  await page.route("**/api/timeline/labels/focus", (route) => {
    goal =
      route.request().method() === "DELETE"
        ? { ...goal, archived: true }
        : { ...goal, ...route.request().postDataJSON() };
    return route.fulfill({ status: 204 });
  });

  await page.goto("/");
  const open = page.getByRole("button", { name: "Focus", exact: true });
  const weekly = page.getByRole("progressbar", { name: "Focus weekly goal" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("progressbar")).toHaveCount(1);
  await expect(weekly).toHaveAttribute("aria-valuemax", "300");
  await expect(weekly).toHaveAttribute("aria-valuenow", "120");
  const hours = page.getByText("2h / 5h", { exact: true });
  const play = page.getByRole("button", { name: "Start timer for Focus" });
  await expect(hours).toBeVisible();
  await expect
    .poll(async () => {
      const label = await open.boundingBox();
      const bar = await weekly.boundingBox();
      const value = await hours.boundingBox();
      const control = await play.boundingBox();
      return (
        !!label &&
        !!bar &&
        !!value &&
        !!control &&
        bar.y >= label.y + label.height &&
        label.x < value.x &&
        value.x < control.x &&
        Math.abs(value.x + value.width / 2 - (bar.x + bar.width / 2)) < 1 &&
        Math.abs(
          value.y + value.height / 2 - (control.y + control.height / 2),
        ) < 1
      );
    })
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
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
  await editor.getByRole("button", { name: "Delete", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete this time goal?",
  });
  await expect(confirmation).toContainText(
    "Its recorded time stays on the timeline.",
  );
  await confirmation.getByRole("button", { name: "Delete time goal" }).click();
  await expect(
    page.getByText("No time goals yet", { exact: true }),
  ).toBeVisible();
  await page.goto("/today?day=2026-08-19");
  await expect(
    page.getByRole("button", { name: /Edit Focus: 10:00 – 12:00/ }),
  ).toBeVisible();
});

test("starts and stops a time goal and can discard a timer from another page", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-08-19T17:00:00Z"));
  const label = {
    id: "focus",
    name: "Focus",
    goalType: "maximum",
    goalMinutes: 60,
    weeklyGoalMinutes: 300,
    color: "#15803d",
  };
  const blocks: Array<{
    id: string;
    labelId: string;
    notes: string;
    startTime: string;
    endTime: string | null;
  }> = [];
  await page.route(/\/api\/planner\?/, (route) =>
    route.fulfill({
      json: {
        days: [],
        tasks: [],
        goals: [],
        overview: null,
        labels: [label],
        blocks,
      },
    }),
  );
  let startCount = 0;
  await page.route("**/api/timeline/timer", (route) => {
    const payload = route.request().postDataJSON();
    expect(payload.labelId).toBe(label.id);
    if (startCount === 0 && !payload.confirmMaximum)
      return route.fulfill({
        status: 400,
        json: {
          _tag: "TimelineError",
          message: "Focus has reached its daily maximum.",
          maximumReached: true,
        },
      });
    blocks.push({
      id: `timer-${++startCount}`,
      labelId: label.id,
      notes: "",
      startTime: "2026-08-19T16:00:00Z",
      endTime: null,
    });
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/timeline/blocks/timer-1/stop", (route) => {
    expect(route.request().method()).toBe("POST");
    blocks[0].endTime = "2026-08-19T17:00:00Z";
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/timeline/blocks/timer-2/timer", (route) => {
    expect(route.request().method()).toBe("DELETE");
    blocks.pop();
    return route.fulfill({ status: 204 });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start timer for Focus" });
  const stop = page.getByRole("button", { name: "Stop timer for Focus" });
  const headerTimer = page
    .locator("header")
    .getByRole("group", { name: "Running timer" });
  await start.click();
  await page
    .getByRole("alertdialog", { name: "Time limit reached" })
    .getByRole("button", { name: "Start anyway" })
    .click();
  const goalName = headerTimer.getByText("Focus");
  await expect(goalName).toBeVisible();
  const elapsed = headerTimer.getByRole("timer");
  await expect(elapsed).toHaveText("1:00:00");
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(headerTimer).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("button", { name: "Switch theme" }),
  ).toBeInViewport({ ratio: 1 });
  const create = page.getByRole("button", { name: "Create", exact: true });
  const headerStop = headerTimer.getByRole("button", {
    name: "Stop and save timer",
  });
  const headerCancel = headerTimer.getByRole("button", {
    name: "Cancel timer",
  });
  await expect
    .poll(async () => {
      const [timer, neighbor, name, time, stopButton, cancelButton] =
        await Promise.all(
          [
            headerTimer,
            create,
            goalName,
            elapsed,
            headerStop,
            headerCancel,
          ].map((item) => item.boundingBox()),
        );
      return (
        !!timer &&
        !!neighbor &&
        !!name &&
        !!time &&
        !!stopButton &&
        !!cancelButton &&
        timer.height === neighbor.height &&
        name.x < time.x &&
        Math.abs(name.y + name.height / 2 - (time.y + time.height / 2)) < 1 &&
        stopButton.width === cancelButton.width &&
        stopButton.height === cancelButton.height
      );
    })
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await stop.click();
  await expect(headerTimer).toBeHidden();
  await expect(page.getByText("1h / 5h", { exact: true })).toBeVisible();

  await start.click();
  await expect(headerTimer).toBeVisible();
  await page.goto("/calendar");
  await headerTimer.getByRole("button", { name: "Cancel timer" }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Cancel this timer?",
  });
  await confirmation
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(headerTimer).toBeVisible();
  await headerTimer.getByRole("button", { name: "Cancel timer" }).click();
  await confirmation.getByRole("button", { name: "Discard timer" }).click();
  await expect(headerTimer).toBeHidden();
  expect(blocks).toHaveLength(1);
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

test("shows time goals above the weekly timeline", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/week?week=2026-08-19");
  const goals = page.getByRole("heading", { name: "Time goals" });
  const timeline = page.getByRole("region", {
    name: "Weekly timeline columns",
  });
  await expect(goals).toBeVisible();
  await expect(timeline).toBeVisible();
  await expect(timeline).toHaveAccessibleDescription(
    /Select an hour to add time/,
  );
  await expect
    .poll(async () => {
      const goalsBox = await goals.boundingBox();
      const timelineBox = await timeline.boundingBox();
      return !!goalsBox && !!timelineBox && goalsBox.y < timelineBox.y;
    })
    .toBe(true);
});

test("scrolls the weekly timeline vertically with the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/week?week=2026-08-19");
  const timeline = page.getByRole("region", {
    name: "Weekly timeline columns",
  });
  await expect(timeline).toBeVisible();
  expect(
    await timeline.evaluate((node) => ({
      vertical: node.scrollHeight > node.clientHeight,
      horizontal: node.scrollWidth > node.clientWidth,
    })),
  ).toEqual({ vertical: false, horizontal: true });

  await timeline.getByText("Monday", { exact: true }).hover();
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 400);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(before);
});

test("navigates weeks and months from the page header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/week?week=2026-08-19");
  const weekNavigation = page.getByRole("navigation", {
    name: "Week navigation",
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Week: Aug 17\s*[–-]\s*23, 2026/,
  );
  await expect(
    weekNavigation.getByRole("link", { name: "Previous week" }),
  ).toHaveAttribute("href", "/week?week=2026-08-10");
  await weekNavigation.getByRole("link", { name: "Next week" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Week: Aug 24\s*[–-]\s*30, 2026/,
  );

  await page.goto("/calendar?month=2026-01&search=run");
  const monthNavigation = page.getByRole("navigation", {
    name: "Month navigation",
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "January 2026",
  );
  await monthNavigation.getByRole("link", { name: "Previous month" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "December 2025",
  );
  expect(new URL(page.url()).searchParams.get("search")).toBe("run");
  await monthNavigation.getByRole("link", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "January 2026",
  );
});

test("switches the month calendar from a grid to a dated list on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/calendar?month=2026-08");
  const calendar = page.getByRole("region", { name: "Month calendar" });
  const weekday = calendar.getByText("Mon", { exact: true });
  const dateLabel = calendar.getByText("Monday, Aug 17", { exact: true });
  await expect(weekday).toBeVisible();
  await expect(dateLabel).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(weekday).toBeHidden();
  await expect(dateLabel).toBeVisible();
  await expect(
    calendar.getByText("Friday, Jul 31", { exact: true }),
  ).toBeHidden();
});

test.describe("timeline timezone", () => {
  test.use({ timezoneId: "UTC" });

  test("snaps the drag preview while moving and scrolling before saving", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-09-01T01:15:00Z"));
    let block = {
      id: "writing",
      labelId: "focus",
      notes: "Writing",
      startTime: "2026-08-31T14:00:00.000Z",
      endTime: "2026-08-31T15:00:00.000Z",
    };
    const allowSave = Promise.withResolvers<void>();
    const refetchStarted = Promise.withResolvers<void>();
    const allowRefetch = Promise.withResolvers<void>();
    let saves = 0;
    await page.route(/\/api\/planner\?/, async (route) => {
      if (saves === 1) {
        refetchStarted.resolve();
        await allowRefetch.promise;
      }
      return route.fulfill({
        json: {
          days: [],
          tasks: [],
          goals: [],
          overview: null,
          blocks: [block],
          labels: [
            {
              id: "focus",
              name: "Focus work",
              goalType: "minimum",
              goalMinutes: 60,
              weeklyGoalMinutes: 300,
              color: "#15803d",
            },
          ],
        },
      });
    });
    await page.route("**/api/timeline/blocks/writing", async (route) => {
      const { startTime, endTime } = route.request().postDataJSON();
      await allowSave.promise;
      block = { ...block, startTime, endTime };
      saves++;
      return route.fulfill({ status: 204 });
    });

    await page.goto("/week?week=2026-08-31");
    const monday = page.getByRole("region", {
      name: "Daily time grid for 2026-08-31",
    });
    const tuesday = page.getByRole("region", {
      name: "Daily time grid for 2026-09-01",
    });
    const edit = monday.getByRole("button", { name: /Edit Writing: 10:00/ });
    await edit.scrollIntoViewIfNeeded();
    const source = await edit.boundingBox();
    const destination = await tuesday.boundingBox();
    if (!source || !destination)
      throw new Error("Both timeline columns must be visible");
    const range = await edit
      .getByText("10:00 – 11:00", { exact: true })
      .boundingBox();
    const duration = await edit
      .getByText("1h 0m", { exact: true })
      .boundingBox();
    const label = await edit
      .getByText("Focus work", { exact: true })
      .boundingBox();
    if (!range || !duration || !label)
      throw new Error("The block must show its time, duration, and label");
    expect(label.y).toBeGreaterThan(range.y);
    expect(
      Math.max(duration.y + duration.height, label.y + label.height),
      JSON.stringify({ source, range, duration, label }),
    ).toBeLessThanOrEqual(source.y + source.height);
    await expect(edit).not.toContainText("·");
    const x = source.x + 20;
    const y = source.y + 12;
    const step = destination.height / 144;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + step);
    const preview = page.locator("[data-timeline-preview]");
    await expect(monday.locator(preview)).toHaveText("10:10 – 11:10");
    const originalColor = await edit.evaluate(
      (node) => getComputedStyle(node.parentElement!).backgroundColor,
    );
    await page.mouse.move(destination.x + 20, y + step + 1);
    await expect(tuesday.locator(preview)).toHaveText("10:10 – 11:10");
    await page.mouse.wheel(0, step);
    await expect(tuesday.locator(preview)).toHaveText("10:20 – 11:20");
    await expect(preview).toHaveCSS("background-color", originalColor);
    expect(saves).toBe(0);

    await page.evaluate(() => {
      document.addEventListener(
        "pointerup",
        () => {
          const original = document.querySelector(
            '[data-timeline-day="2026-08-31"] [data-time-block="writing"]',
          );
          const preview = document.querySelector(
            '[data-timeline-day="2026-09-01"] [data-timeline-preview]',
          );
          const moved = document.querySelector(
            '[data-timeline-day="2026-09-01"] [data-time-block="writing"]',
          );
          document.body.dataset.dropHandoff = String(
            (!original || getComputedStyle(original).visibility === "hidden") &&
              !!(preview || moved),
          );
        },
        { once: true },
      );
    });
    await page.mouse.up();
    await expect(page.locator("body")).toHaveAttribute(
      "data-drop-handoff",
      "true",
    );
    await expect(preview).toHaveCount(0);
    const moved = tuesday.getByRole("button", {
      name: /Edit Writing: 10:20 – 11:20/,
    });
    try {
      await expect(moved).toBeVisible();
      allowSave.resolve();
      await refetchStarted.promise;
      await expect(moved).toBeVisible();
    } finally {
      allowSave.resolve();
      allowRefetch.resolve();
    }
    await expect(moved).toBeEnabled();
    expect(block.startTime).toBe("2026-09-01T14:20:00.000Z");
    expect(saves).toBe(1);

    const movedBox = await moved.boundingBox();
    if (!movedBox) throw new Error("The moved block must be visible");
    await page.mouse.move(movedBox.x + 20, movedBox.y + 12);
    await page.mouse.down();
    await page.mouse.move(movedBox.x + 20, movedBox.y + 12 + step);
    await expect(preview).toHaveText("10:30 – 11:30");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
    await expect(moved).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Edit time block" }),
    ).toBeHidden();
    expect(saves).toBe(1);

    const rejectSave = Promise.withResolvers<void>();
    await page.route("**/api/timeline/blocks/writing", async (route) => {
      await rejectSave.promise;
      return route.fulfill({ status: 500 });
    });
    await page.mouse.move(movedBox.x + 20, movedBox.y + 12);
    await page.mouse.down();
    await page.mouse.move(movedBox.x + 20, movedBox.y + 12 + step);
    await page.mouse.up();
    try {
      await expect(
        tuesday.getByRole("button", { name: /Edit Writing: 10:30 – 11:30/ }),
      ).toBeVisible();
    } finally {
      rejectSave.resolve();
    }
    await expect(page.getByRole("alert")).toContainText("Please try again.");
    await expect(moved).toBeVisible();
  });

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
            {
              id: "running",
              labelId: "focus",
              notes: "Current session",
              startTime: "2026-09-01T01:14:00.000Z",
              endTime: null,
            },
          ],
        },
      }),
    );
    await page.goto("/today");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Today: Monday, Aug 31, 2026",
    );
    const grid = page.getByRole("region", {
      name: "Daily time grid for 2026-08-31",
    });
    const block = grid.getByRole("button", {
      name: /Edit Evening work: 20:30 – 21:00/,
    });
    const activeBlock = grid.getByRole("button", {
      name: /Edit Current session:.*running/i,
    });
    await expect(activeBlock).toBeVisible();
    await expect(activeBlock).toHaveText("Current session");
    await expect(activeBlock).toHaveCSS("height", "24px");
    await expect(block).toBeVisible();
    const gridBox = await grid.boundingBox();
    const blockBox = await block.boundingBox();
    expect(gridBox).not.toBeNull();
    expect(blockBox).not.toBeNull();
    if (gridBox && blockBox) {
      expect((blockBox.y - gridBox.y) / gridBox.height).toBeCloseTo(20.5 / 24);
    }
    await block.click();
    await expect(page.getByLabel("Start", { exact: true })).toHaveValue(
      "2026-08-31T20:30",
    );
    await expect(
      page.getByLabel("End (empty if running)", { exact: true }),
    ).toHaveValue("2026-08-31T21:00");

    await page.goto("/today?day=2026-09-01");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Tuesday, Sep 1, 2026",
    );
  });
});
