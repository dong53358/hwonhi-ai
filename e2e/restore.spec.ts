import { expect, type Page, test } from "@playwright/test";

const log = (page: Page) => page.getByRole("log");
const card = (page: Page) => page.getByRole("region", { name: "되묻기" });

async function ask(page: Page, question: string) {
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill(question);
  await input.press("Enter");
}

// hydration 에러는 화면이 멀쩡해 보여도 콘솔에 남는다
test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("되물은 채로 새로고침해도 답할 수 있고, 답변과 출처와 고른 답도 남는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "노트북 추천해줘");
  await expect(card(page)).toBeVisible();

  await page.reload();
  await card(page).getByRole("button", { name: "사무용" }).click();
  await expect(log(page)).toContainText("‘노트북 추천해줘 → 사무용’에 대한 답");
  const href = await page.getByRole("link", { name: /실행 과정 보기/ }).getAttribute("href");

  await page.reload();
  await expect(card(page)).toContainText("내 답: 사무용");
  await expect(card(page).getByRole("button")).toHaveCount(0);
  await expect(log(page)).toContainText("‘노트북 추천해줘 → 사무용’에 대한 답");
  await expect(page.getByRole("region", { name: "출처" }).getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /실행 과정 보기/ })).toHaveAttribute("href", href!);
});

test("불러온 대화의 질문을 고칠 수 있고, 지워진 대화는 다시 나타나지 않는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "첫 번째 질문");
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  await ask(page, "두 번째 질문");
  await expect(log(page)).toContainText("‘두 번째 질문’에 대한 답");

  await page.reload();
  await page.getByRole("button", { name: "수정" }).last().click();
  const editor = page.getByRole("textbox", { name: "질문 수정" });
  await editor.fill("고친 질문");
  await editor.press("Enter");
  await expect(log(page)).toContainText("‘고친 질문’에 대한 답");

  await page.reload();
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  await expect(log(page)).toContainText("‘고친 질문’에 대한 답");
  await expect(log(page)).not.toContainText("두 번째 질문");
});

test("새 대화를 누른 뒤 새로고침하면 빈 화면이다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.getByRole("button", { name: "새 대화" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await expect(log(page)).toHaveCount(0);
});

test("답변을 기다리다 새로고침해도 답변이 보인다", async ({ page }) => {
  await page.goto("/chat");
  const sent = page.waitForRequest("**/api/chat");
  await ask(page, "첫 번째 질문");
  await sent;
  await page.reload();
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
});

test("대화를 불러오지 못하면 다시 불러올 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");

  await page.route("**/api/chat/*", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("서버에 연결하지 못했어요");
  await page.unroute("**/api/chat/*");
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
});
