import { expect, type Page, test } from "@playwright/test";

const log = (page: Page) => page.getByRole("log");
const approval = (page: Page) => page.getByRole("region", { name: "환불 승인" });

async function openPast(page: Page) {
  await page.getByRole("button", { name: "지난 대화" }).click();
  return page.getByRole("dialog", { name: "지난 대화" });
}

async function ask(page: Page, question: string) {
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill(question);
  await input.press("Enter");
}

test("승인하지 않고 떠난 대화를 새 탭의 지난 대화에서 열어 이어서 처리한다", async ({ page, context }) => {
  await page.goto("/chat");
  await expect(await openPast(page)).toContainText("아직 지난 대화가 없어요.");
  await page.keyboard.press("Escape");
  await ask(page, "주문 1002 환불해 주세요");
  await expect(approval(page)).toBeVisible();
  await page.getByRole("button", { name: "새 대화" }).click();
  await ask(page, "환불 규정 알려주세요");
  await expect(log(page)).toContainText("7일 안에 환불");
  await page.close();

  const other = await context.newPage();
  await other.goto("/chat");
  const items = (await openPast(other)).getByRole("listitem");
  // 최근에 질문한 대화가 위에 있다
  await expect(items).toContainText([/환불 규정 알려주세요/, /주문 1002 환불해 주세요.*승인 대기/]);
  await items.nth(1).getByRole("button").click();
  await approval(other).getByRole("button", { name: "승인" }).click();
  await expect(log(other)).toContainText("운동화 89,000원을 환불했어요.");

  const reopened = (await openPast(other)).getByRole("listitem");
  await expect(reopened.nth(1)).toContainText("보고 있는 대화");
  await expect(reopened.nth(1)).not.toContainText("승인 대기");
  await reopened.nth(0).getByRole("button").click();
  await expect(log(other)).toContainText("7일 안에 환불");
  await expect(log(other)).not.toContainText("1002");

  // 연 대화도 새로고침하면 그대로다
  await other.reload();
  await expect(log(other)).toContainText("7일 안에 환불");
});

test("로고를 누르면 첫 화면으로 가고, 돌아오면 대화가 남아 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "환불 규정 알려주세요");
  await expect(log(page)).toContainText("7일 안에 환불");
  await page.getByRole("link", { name: "훤히" }).click();
  await expect(page).toHaveURL(/:3100\/$/);
  await page.getByRole("link", { name: "상담 시작하기" }).click();
  await expect(log(page)).toContainText("7일 안에 환불");
});

test("한 페이지뿐이어도 전체 개수와 페이지를 보여준다", async ({ page, request }) => {
  await request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question: "목록이 하나뿐일 때" } });
  await page.goto("/admin/traces?q=목록이 하나뿐일 때");
  await expect(page.getByRole("navigation", { name: "페이지" })).toContainText("1 / 1 (대화 1개)");
});
