import { test, expect, type Page } from "@playwright/test";
async function width(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}
async function sample(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore sample workspace" }).click();
  await expect(
    page.getByText("Sample workspace", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Action queue", { exact: false })).toBeVisible();
}
test("desktop, two tabs, assign through resident reopening and review history", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.text().includes("Query data cannot be undefined"))
      errors.push("A query returned undefined.");
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "screenshots/home.png" });
  await page.getByRole("button", { name: "Explore sample workspace" }).click();
  await expect(page.locator(".pin").first()).toBeVisible();
  await waitForMap(page);
  await width(page);
  await page.screenshot({ path: "screenshots/overview.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await waitForMap(page);
  await page.screenshot({
    path: "screenshots/mobile-overview.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const second = await context.newPage();
  await second.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await sample(second);
  await page.getByText("Gulshan Block 7", { exact: true }).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Manual review")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await page.goto("/repairs/PA-1048");
  await page
    .getByLabel("Decision reason")
    .fill("Visible flow through closed tap.");
  await page.getByRole("button", { name: "Accept report" }).click();
  await expect(
    second.locator(".ticket").filter({ hasText: "Gulshan" }),
  ).toContainText("Awaiting technician");
  await second.close();
  await page
    .getByLabel("Available technician")
    .selectOption({ label: "Hassan Raza" });
  await page.getByRole("button", { name: "Assign technician" }).click();
  await page.getByText(/Sample event · Technician arrives/).click();
  await page.getByText(/Sample event · Technician submits proof/).click();
  await expect(page.locator(".compare img")).toHaveCount(2);
  await page
    .getByRole("button", { name: /Zoom before/ })
    .first()
    .click();
  await page.keyboard.press("ArrowRight");
  await expect(drawer.getByText(/after · Round/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByLabel("Decision reason")
    .fill("New tap visible, no active leak.");
  await page.getByRole("button", { name: "Approve repair" }).click();
  await expect(page.getByText(/Still broken/)).toBeVisible();
  await page.reload();
  await page.getByText(/Still broken/).click();
  await expect(page.getByText(/Reopened · Resident/)).toBeVisible();
  await expect(page.getByText(/Verified · Administrator/)).toBeVisible();
  await page.goto("/insights");
  await expect(page.getByText("Reopen events").locator("h2")).toHaveText("1");
  await page.goto("/points");
  await page.getByText("View QR").first().click();
  await expect(page.locator(".qr img")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/repairs?filter=ready");
  await page
    .getByRole("button", { name: "Assign", exact: true })
    .first()
    .click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  for (const route of ["workers", "team", "alerts", "settings"]) {
    await page.goto("/" + route);
    await expect(page.locator("h1")).toBeVisible();
    await width(page);
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login/);
  expect(errors).toEqual([]);
});
test("mobile, tile failure, zero data, QR and keyboard navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await width(page);
  await page.screenshot({ path: "screenshots/mobile-home.png" });
  await sample(page);
  await expect(page.getByText(/Map tiles unavailable/)).toBeVisible();
  await width(page);
  await page.screenshot({
    path: "screenshots/mobile-tiles-offline.png",
    fullPage: true,
  });
  await page.getByText("Saddar Market").first().click();
  await expect(page.getByText("Review repair evidence")).toBeVisible();
  await width(page);
  await page.keyboard.press("Escape");
  await page.getByLabel("Navigation", { exact: true }).click();
  await page
    .getByRole("dialog")
    .getByText("Water points", { exact: true })
    .click();
  await page.getByText("View QR").first().click();
  await expect(page.locator(".qr img")).toBeVisible();
  await page.keyboard.press("Escape");
  for (const route of [
    "repairs",
    "team",
    "map",
    "workers",
    "insights",
    "alerts",
    "settings",
  ]) {
    await page.goto("/" + route);
    await expect(page.locator("h1")).toBeVisible();
    await width(page);
  }
  await page.evaluate(() =>
    localStorage.setItem(
      "paani.sample.v2",
      JSON.stringify({ members: [], reports: [], alerts: [] }),
    ),
  );
  await page.goto("/overview");
  await expect(page.getByText("View water points & QR codes")).toBeVisible();
});
async function waitForMap(page: Page) {
  await page
    .waitForFunction(
      () => {
        const tiles = [
          ...document.querySelectorAll<HTMLImageElement>(".leaflet-tile"),
        ];
        return (
          tiles.length > 0 &&
          tiles.every(
            (i) =>
              i.complete &&
              i.naturalWidth > 0 &&
              getComputedStyle(i).opacity === "1",
          )
        );
      },
      null,
      { timeout: 20000 },
    )
    .catch(() => {});
}
test("offline login retains sample choice without live fallback", async ({
  page,
}) => {
  await page.route("**/health", (r) => r.abort());
  await page.goto("/repairs/PA-1048");
  await expect(page.getByText(/API unavailable/)).toBeVisible();
  await expect(page.getByText("Sample workspace", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Explore sample workspace" }).click();
  await expect(page.getByText("Manual review")).toBeVisible();
});

test("slow sample images, proof returned for more evidence, worker confirmation and reply", async ({
  page,
}) => {
  await page.route("**/fixture-before.webp", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Explore sample workspace" }).click();
  await expect(
    page.getByText("Sample workspace", { exact: true }),
  ).toBeVisible();
  await page.goto("/repairs/PA-1046");
  await expect(page.getByText("Loading image…").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Zoom before/ })).toBeVisible();
  await page.getByRole("combobox", { name: "Decision" }).selectOption("no");
  await page
    .getByLabel("Decision reason")
    .fill("Show the replacement handle from the side.");
  await page.getByRole("button", { name: "Request more proof" }).click();
  await expect(page.getByRole("heading", { name: "Imran Ali" })).toBeVisible();
  await page.getByText("Sample event · Technician submits proof").click();
  await expect(page.getByText("Earlier evidence · Round 1")).toBeVisible();
  await page.goto("/team");
  const toggle = page.getByRole("switch", { name: /Hassan/ });
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await page.getByText("Enable worker", { exact: true }).click();
  await expect(toggle).toBeChecked();
  await page.goto("/alerts");
  await page
    .getByLabel("Reply text")
    .first()
    .fill("Acknowledged and checking with the team.");
  await page.getByRole("button", { name: "Send reply" }).first().click();
  await expect(
    page.getByText("Reply · Acknowledged and checking with the team."),
  ).toBeVisible();
});
