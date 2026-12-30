import { expect, test } from "@playwright/test";

test("질문 칸 아래에서 개인정보처리방침을 새 탭으로 열고, 좁은 화면에서도 넘치지 않는다", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/chat");
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: "개인정보처리방침" }).click();
  const privacy = await opened;
  await expect(privacy.getByRole("heading", { level: 1 })).toHaveText("개인정보처리방침");
  await expect(privacy.getByRole("main").getByRole("link")).toHaveAttribute("href", /^mailto:/);
  await privacy.setViewportSize({ width: 360, height: 740 });
  expect(await privacy.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
