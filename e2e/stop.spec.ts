import { expect, type Page, test } from "@playwright/test";
import { ask, LONG_QUESTION } from "./ask";

const log = (page: Page) => page.getByRole("log");
const input = (page: Page) => page.getByRole("textbox", { name: "질문", exact: true });
const stopButton = (page: Page) => page.getByRole("button", { name: "중단", exact: true });

test("답변이 나눠서 보이고, 중단하면 쓴 데까지 남으며, 바로 다음 질문을 할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, LONG_QUESTION);
  // 다 쓰기 전에 앞부분이 먼저 보인다. 가짜 AI가 첫 글자를 보내기까지 5초쯤 걸린다
  await expect(log(page)).toContainText("‘천천히", { timeout: 15_000 });
  await expect(log(page)).not.toContainText("대한 답이에요");
  await stopButton(page).click();

  await expect(log(page)).toContainText("중단함");
  await expect(log(page)).not.toContainText("대한 답이에요");
  await expect(page.getByRole("region", { name: "답을 만든 과정" }).getByRole("button")).toHaveText(/작업하다 중단했어요$/);
  await expect(input(page)).toBeFocused();
  const href = await page.getByRole("link", { name: /실행 과정 보기/ }).getAttribute("href");

  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText(`‘안녕하세요’에 대한 답이에요. 앞에서는 ${LONG_QUESTION}`);

  await page.reload();
  await expect(log(page)).toContainText("중단함");
  await expect(log(page)).toContainText("‘천천히");

  await page.goto(href!);
  const article = page.getByRole("article");
  await expect(article).toContainText("취소됨");
  await expect(article).toContainText("‘천천히");
  await expect(article).not.toContainText("도구 실패");
});

test("답변을 쓰기 전에도 중단할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "천천히 답하기");
  await stopButton(page).click();
  await expect(log(page)).toContainText("중단함");
  await expect(page.getByRole("button", { name: "보내기" })).toBeVisible();
  await page.reload();
  await expect(log(page)).toContainText("천천히 답하기");
  await expect(log(page)).toContainText("중단함");
});

test("위로 올려 읽는 동안에는 답변이 와도 끌어내리지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await page.goto("/chat");
  for (const question of ["첫 번째 질문", "두 번째 질문"]) {
    await ask(page, question);
    await expect(log(page)).toContainText(`‘${question}’에 대한 답`);
    await expect(page.getByRole("button", { name: "보내기" })).toBeVisible();
  }
  await ask(page, "천천히 답하기");
  await expect(stopButton(page)).toBeEnabled();
  const main = page.getByRole("main");
  await main.evaluate((element) => element.scrollTo(0, 0));
  await expect(log(page)).toContainText("‘천천히 답하기’에 대한 답이에요. 앞에서는");
  await expect(page.getByRole("button", { name: "보내기" })).toBeVisible();
  expect(await main.evaluate((element) => element.scrollTop)).toBe(0);
});
