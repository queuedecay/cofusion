import { expect, test, type Page } from "@playwright/test";

async function prepare(page: Page) {
  await page.getByRole("button", { name: "Follow this prompt" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  for (let step = 0; step < 5; step++)
    await page.getByRole("button", { name: "Add next layer" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

test("assembles context and completes an offline demo without API calls", async ({
  page,
}) => {
  const apiCalls: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiCalls.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Follow this prompt" }).click();
  await page.getByLabel("Markdown files").fill("0");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(
    "Lay the foundation",
  );
  const fills: number[] = [];
  for (let step = 0; step < 5; step++) {
    await page.getByRole("button", { name: "Add next layer" }).click();
    fills.push(
      await page
        .locator(".context-track")
        .nth(1)
        .locator(".track-fill")
        .evaluateAll(
          (elements) => elements[0]?.getBoundingClientRect().width ?? 0,
        ),
    );
    if (step === 3) {
      await expect(page.getByText("External · size unknown")).toBeVisible();
      await page.getByLabel("Include expiry snippet").check();
    }
  }
  expect(fills[1]).toBeGreaterThan(fills[0]);
  const total = await page.locator(".track-label").allTextContents();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Add next layer" }).click();
  expect(await page.locator(".track-label").allTextContents()).toEqual(total);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByText("A CLOUD SERVICE", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Run the demo" }).click();
  await expect(page.getByText("A route takes shape.")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toContainText(
    "Cascade",
  );
  await page.getByRole("button", { name: "Begin the session" }).click();
  await expect(
    page.getByText("This is the end of the showcase", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Explore again" }).click();
  expect(apiCalls).toEqual([]);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.context().setOffline(false);
});

for (const pattern of ["single", "critique"]) {
  test(`reveals ${pattern} and supports cancellation and restart`, async ({
    page,
  }) => {
    await page.goto("/");
    await prepare(page);
    await page
      .getByLabel("Explore an example orchestration")
      .selectOption(pattern);
    await page.getByRole("button", { name: "Run the demo" }).click();
    await expect(page.getByText("A route takes shape.")).toBeVisible();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    if (pattern === "critique") {
      await expect(
        page.getByText("INDEPENDENT CRITIQUE · PARALLEL"),
      ).toBeVisible();
      await expect(
        page.locator(".workflow-row.parallel .workflow-step"),
      ).toHaveCount(2);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.getByRole("button", { name: "Cancel run" }).click();
      await expect(page.getByRole("alert")).toContainText("Run cancelled");
    } else await expect(page.getByText("Phase-free Single")).toBeVisible();
    await page.getByRole("button", { name: "Restart", exact: true }).click();
    await expect(page.getByLabel("Your prompt")).toBeVisible();
  });
}

test("measures attachments and supports keyboard navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#files").setInputFiles({
    name: "context.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("café 🚀"),
  });
  await expect(
    page.getByRole("button", { name: "Remove context.md" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove context.md" }).click();
  await expect(
    page.getByRole("button", { name: "Remove context.md" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Follow this prompt" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("live unavailable state remains explicit without submitting a prompt", async ({
  page,
}) => {
  let submissions = 0;
  await page.route("**/api/connect", (route) =>
    route.fulfill({
      json: {
        available: false,
        tiers: [],
        message: "Model catalog unavailable (test fixture).",
      },
    }),
  );
  await page.route("**/api/run", (route) => {
    submissions++;
    return route.abort();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Live SDK", exact: true }).click();
  await page.getByRole("button", { name: "Connect local Copilot" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Model catalog unavailable",
  );
  await prepare(page);
  await expect(
    page.getByRole("button", { name: "Send to Fusion" }),
  ).toBeDisabled();
  expect(submissions).toBe(0);
});

test("live route-only telemetry reveals no invented phases and navigation never resubmits", async ({
  page,
}) => {
  const bodies: unknown[] = [];
  await page.route("**/api/connect", (route) =>
    route.fulfill({
      json: {
        available: true,
        tiers: [
          { id: "test-tier", name: "Test preference", description: "Fixture" },
        ],
        message: "Controlled test connection",
      },
    }),
  );
  await page.route("**/api/run", async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        [
          { type: "routing" },
          {
            type: "route",
            route: {
              pattern: "critique",
              primary: "reported-test-model",
              secondary: null,
              phases: [],
            },
          },
          { type: "end" },
        ]
          .map((event) => JSON.stringify(event))
          .join("\n") + "\n",
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Live SDK", exact: true }).click();
  await page.getByRole("button", { name: "Connect local Copilot" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Controlled test connection",
  );
  await prepare(page);
  expect(bodies).toHaveLength(0);
  await page.getByRole("button", { name: "Send to Fusion" }).click();
  await expect(page.getByText("A route takes shape.")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByText("phase plan was not supplied", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Phase-free Single")).toHaveCount(0);
  await page.getByRole("button", { name: "Begin the session" }).click();
  await expect(
    page.getByText("execution completion has not been reported", {
      exact: false,
    }),
  ).toBeVisible();
  expect(bodies).toEqual([
    {
      input: {
        prompt:
          "Find out why users are being logged out unexpectedly, and propose a fix for the session refresh flow.",
        attachments: [],
      },
      tier: "test-tier",
    },
  ]);
});
