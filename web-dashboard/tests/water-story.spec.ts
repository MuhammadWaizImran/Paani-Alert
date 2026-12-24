import { expect, test } from "@playwright/test";

test("report and reopen a sample ticket without signing in", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("header > div a[href='#demo']").first().click();
  const demo = page.locator("#demo");
  await expect(demo).toBeInViewport();
  for (const [action, status] of [
    ["Take sample photo", "Saved on this phone"],
    ["Reconnect", "Received"],
    ["Assign technician", "Assigned"],
    ["Submit repair photo", "Awaiting review"],
    ["Verify sample repair", "Verified"],
  ]) {
    await demo.getByRole("button", { name: action, exact: true }).click();
    await expect(demo.getByText(status, { exact: true })).toBeVisible();
    await expect(demo.getByText("PA-014")).toBeVisible();
  }
  await demo.getByRole("button", { name: "Compare the photos" }).click();
  const proof = page.locator("#proof");
  await expect(proof).toBeInViewport();
  const slider = proof.getByRole("slider");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await proof.getByRole("button", { name: "Still broken" }).click();
  await proof.getByRole("link", { name: "Follow the next visit" }).click();
  await expect(demo.getByText("Reopened", { exact: true })).toBeVisible();
  await expect(demo.getByText("PA-014")).toBeVisible();
  await demo.getByRole("button", { name: "Restart demo" }).click();
  await expect(demo.getByRole("button", { name: "Take sample photo" })).toBeVisible();
});
