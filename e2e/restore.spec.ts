import { expect, type Page, test } from "@playwright/test";

const log = (page: Page) => page.getByRole("log");
const approval = (page: Page) => page.getByRole("region", { name: "환불 승인" });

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

test("승인 대기 중에 새로고침해도 승인할 수 있고, 답변과 승인한 카드도 남는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "주문 1002 환불해 주세요");
  await expect(approval(page)).toBeVisible();

  await page.reload();
  await expect(log(page)).toContainText("주문 1002 환불해 주세요");
  await approval(page).getByRole("button", { name: "승인" }).click();
  await expect(log(page)).toContainText("운동화 89,000원을 환불했어요.");
  const href = await page.getByRole("link", { name: /실행 과정 보기/ }).getAttribute("href");

  await page.reload();
  await expect(approval(page)).toContainText("환불을 승인했어요");
  await expect(approval(page).getByRole("button")).toHaveCount(0);
  await expect(log(page)).toContainText("운동화 89,000원을 환불했어요.");
  await expect(page.getByRole("link", { name: /실행 과정 보기/ })).toHaveAttribute("href", href!);
});

test("새로고침한 뒤에도 거절할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "주문 1002 환불해 주세요");
  await expect(approval(page)).toBeVisible();
  await page.reload();
  await approval(page).getByRole("button", { name: "거절" }).click();
  await expect(log(page)).toContainText("환불을 진행하지 않았어요.");
  await page.reload();
  await expect(approval(page)).toContainText("환불을 거절했어요");
});

test("불러온 대화의 질문을 고칠 수 있고, 지워진 대화는 다시 나타나지 않는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "주문 1001 어디쯤 왔어요?");
  await expect(log(page)).toContainText("대전 물류센터");
  await ask(page, "주문 1003 어디쯤 왔어요?");
  await expect(log(page)).toContainText("텀블러");

  await page.reload();
  await page.getByRole("button", { name: "수정" }).last().click();
  const editor = page.getByRole("textbox", { name: "질문 수정" });
  await editor.fill("환불해 주세요");
  await editor.press("Enter");
  await expect(log(page)).toContainText("아직 배송 중이라 환불할 수 없어요");

  await page.reload();
  await expect(log(page)).toContainText("대전 물류센터");
  await expect(log(page)).toContainText("아직 배송 중이라 환불할 수 없어요");
  await expect(log(page)).not.toContainText("1003");
  await expect(log(page)).not.toContainText("텀블러");
});

test("새 대화를 누른 뒤 새로고침하면 빈 화면이다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "환불 규정 알려주세요");
  await expect(log(page)).toContainText("7일 안에 환불");
  await page.getByRole("button", { name: "새 대화" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "무엇을 도와드릴까요?" })).toBeVisible();
  await expect(log(page)).toHaveCount(0);
});

test("답변을 기다리다 새로고침해도 답변이 보인다", async ({ page }) => {
  await page.goto("/chat");
  const sent = page.waitForRequest("**/api/chat");
  await ask(page, "주문 1001 어디쯤 왔어요?");
  await sent;
  await page.reload();
  await expect(log(page)).toContainText("대전 물류센터");
});

test("대화를 불러오지 못하면 다시 불러올 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "환불 규정 알려주세요");
  await expect(log(page)).toContainText("7일 안에 환불");

  await page.route("**/api/chat/*", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("서버에 연결하지 못했어요");
  await page.unroute("**/api/chat/*");
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(log(page)).toContainText("7일 안에 환불");
});
