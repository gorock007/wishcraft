import { expect, test } from "@playwright/test";

test("the NaatiAce learner can open the private wish flow", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/demo/naatiace");
  await expect(
    page.getByRole("heading", { name: "Good evening, Ava" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Wish", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Wish feedback" }),
  ).toBeVisible();
  await expect(page.getByLabel("Your wish")).toBeVisible();
  await expect(errors).toEqual([]);
});

test("the operator dashboard exposes the seeded pilot evidence", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "NaatiAce" })).toBeVisible();
  await expect(page.getByText("Interactive previews")).toBeVisible();
  await expect(page.getByText("3/3 merged")).toBeVisible();
  await expect(errors).toEqual([]);
});
