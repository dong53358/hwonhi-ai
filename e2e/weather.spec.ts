import { expect, test } from "@playwright/test";
import { ask } from "./ask";

test("날씨를 물으면 지역을 되묻고, 받은 날씨를 카드로 보여주며, 새로고침해도 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/chat");
  await ask(page, "오늘 날씨 어때?");
  await page.getByRole("button", { name: "부산" }).click();
  const card = page.getByRole("region", { name: "부산 날씨" });
  const process = page.getByRole("region", { name: "답을 만든 과정" }).last();

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(card).toContainText("0°맑음체감 -4°");
    const days = card.getByRole("list", { name: "7일 예보" }).getByRole("listitem");
    await expect(days).toHaveCount(7);
    await expect(days.first()).toContainText("오늘");
    await expect(days.nth(4).getByRole("img", { name: "눈" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open-Meteo" })).toBeVisible();
    await expect(process.getByRole("button")).toHaveText(/작업했어요 · 부산 날씨를 확인했어요$/);
  }
  // 좁은 화면에서도 옆으로 넘치지 않는다
  expect(await page.getByRole("main").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});

test("날씨와 웹 검색을 함께 쓰고, 확인하지 못한 지역이 있으면 알린다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "서울 날씨와 전시, 없는섬 날씨");
  const log = page.getByRole("log");
  await expect(page.getByRole("region", { name: "서울 날씨" })).toBeVisible();
  await expect(log).toContainText("일부 지역의 날씨를 확인하지 못했어요.");
  await expect(page.getByRole("region", { name: "출처" })).toBeVisible();
  await expect(page.getByRole("region", { name: "답을 만든 과정" })).toContainText("서울 날씨를 확인했어요 · 날씨 조회 실패 · 웹에서 2곳을 찾아봤어요");

  await ask(page, "없는섬 날씨");
  await expect(log).toContainText("날씨를 확인하지 못해 AI가 알고 있는 내용으로 답했어요.");
  await expect(page.getByRole("region", { name: "없는섬 날씨" })).toHaveCount(0);
});
