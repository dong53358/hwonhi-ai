import { expect, test } from "@playwright/test";
import { ask } from "./ask";

test("질문에 쓴 주소를 읽어 답하고, 열지 못하거나 앞부분만 읽은 것을 알리며, 새로고침해도 남는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/chat");
  await ask(page, "https://example.com/long https://example.com/missing 비교해줘");
  const log = page.getByRole("log");
  const process = page.getByRole("region", { name: "답을 만든 과정" });

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(log).toContainText("주신 주소 중 일부를 열지 못했어요.");
    await expect(log).toContainText("문서가 길어 앞부분만 읽었어요.");
    await expect(page.getByRole("region", { name: "출처" }).getByRole("link")).toHaveText([/\/long 문서/]);
    await process.getByRole("button").click();
    await expect(process.getByRole("button")).toHaveText(/작업했어요 · 문서 1개를 읽었어요 · 문서 읽기 실패$/);
    await expect(process.getByRole("listitem").filter({ hasText: "앞부분만 읽음" }).last()).toContainText("/long 문서");
    await expect(process.getByRole("listitem").filter({ hasText: "열지 못함" }).last()).toContainText("https://example.com/missing");
  }
  // 좁은 화면에서도 옆으로 넘치지 않는다
  expect(await page.getByRole("main").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

  await ask(page, "https://example.com/missing 요약해줘");
  await expect(log).toContainText("주신 주소를 열지 못했어요.");
});
