import { expect, test } from "@playwright/test";

test("실행 목록은 대화별로 묶이고, 상세에서 같은 대화의 질문으로 옮겨 갈 수 있다", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  const log = page.getByRole("log");
  await page.goto("/chat");
  await input.fill("첫 번째 질문");
  await input.press("Enter");
  await expect(log).toContainText("‘첫 번째 질문’에 대한 답");
  await input.fill("이어지는 질문");
  await input.press("Enter");
  await expect(log).toContainText("‘이어지는 질문’에 대한 답");
  await page.getByRole("button", { name: "새 대화" }).click();
  await input.fill("다른 대화");
  await input.press("Enter");
  await expect(log).toContainText("‘다른 대화’에 대한 답");

  await page.goto("/admin/traces");
  const threads = page.getByRole("main").locator("section");
  await expect(threads.nth(0)).toContainText("테스트 · 질문 1개");
  await expect(threads.nth(0)).toContainText("다른 대화");
  await expect(threads.nth(1)).toContainText("테스트 · 질문 2개");
  await expect(threads.nth(1).getByRole("link")).toContainText(["첫 번째 질문", "이어지는 질문"]);

  await threads.nth(1).getByRole("link", { name: /이어지는 질문/ }).click();
  const nav = page.getByRole("navigation", { name: "같은 대화의 질문" });
  await expect(nav).toContainText("질문 2개 중 2번째");
  await nav.getByRole("link", { name: /이전 질문/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("첫 번째 질문");
  await expect(nav.getByRole("link", { name: /다음 질문.*이어지는 질문/ })).toBeVisible();
});
