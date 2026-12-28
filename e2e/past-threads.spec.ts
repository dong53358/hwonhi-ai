import { expect, type Page, test } from "@playwright/test";
import { ask } from "./ask";

const log = (page: Page) => page.getByRole("log");
const card = (page: Page) => page.getByRole("region", { name: "되묻기" });

const past = (page: Page) => page.getByRole("navigation", { name: "지난 대화" });

test("답하지 않고 떠난 대화를 새 탭의 지난 대화에서 열어 이어서 처리한다", async ({ page, context }) => {
  await page.goto("/chat");
  await expect(past(page)).toContainText("아직 지난 대화가 없어요.");
  await ask(page, "노트북 추천해줘");
  await expect(card(page)).toBeVisible();
  await page.getByRole("button", { name: "새 대화" }).click();
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.close();

  const other = await context.newPage();
  await other.goto("/chat");
  const items = past(other).getByRole("listitem");
  // 최근에 질문한 대화가 위에 있다
  await expect(items).toContainText([/안녕하세요/, /노트북 추천해줘.*응답 대기/]);
  await items.nth(1).getByRole("button").click();
  await card(other).getByRole("button", { name: "사무용" }).click();
  await expect(log(other)).toContainText("→ 사무용’에 대한 답");

  const reopened = past(other).getByRole("listitem");
  await expect(reopened.nth(1).getByRole("button")).toHaveAttribute("aria-current", "true");
  await expect(reopened.nth(1)).not.toContainText("응답 대기");
  await reopened.nth(0).getByRole("button").click();
  await expect(log(other)).toContainText("‘안녕하세요’에 대한 답");
  await expect(log(other)).not.toContainText("노트북");

  // 연 대화도 새로고침하면 그대로다
  await other.reload();
  await expect(log(other)).toContainText("‘안녕하세요’에 대한 답");
});

test("실행 기록에서도 지난 대화를 열거나 새 대화를 시작할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  const menu = page.getByRole("navigation", { name: "메뉴", exact: true });
  await menu.getByRole("link", { name: "실행 기록" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await menu.getByRole("button", { name: "새 대화" }).click();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();

  await menu.getByRole("link", { name: "실행 기록" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await past(page).getByRole("button", { name: /안녕하세요/ }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
});

test("지난 대화는 처음에 펼쳐져 있고, 접으면 새로고침해도 접혀 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  const toggle = past(page).getByRole("button", { name: "지난 대화", exact: true });
  const item = past(page).getByRole("listitem");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(item).toBeVisible();
  await toggle.click();
  await expect(item).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(item).toBeHidden();
  await toggle.click();
  await expect(item).toBeVisible();
});

test("답을 만드는 동안에는 새 대화와 지난 대화를 누를 수 없다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "천천히 답하기");
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "새 대화" })).toBeDisabled();
  await expect(past(page).getByRole("listitem").getByRole("button")).toBeDisabled();
  await page.getByRole("button", { name: "중단", exact: true }).click();
  await expect(page.getByRole("button", { name: "새 대화" })).toBeEnabled();
  await expect(past(page).getByRole("listitem").getByRole("button")).toBeEnabled();
});

test("로고를 누르면 첫 화면으로 가고, 돌아오면 대화가 남아 있다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.getByRole("link", { name: "훤히" }).click();
  await expect(page).toHaveURL(/:3100\/$/);
  await page.getByRole("link", { name: "대화 시작하기" }).click();
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
});

test("한 페이지뿐이어도 전체 개수와 페이지를 보여준다", async ({ page }) => {
  await page.request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question: "목록이 하나뿐일 때" } });
  await page.goto("/admin/traces?q=목록이 하나뿐일 때");
  await expect(page.getByRole("navigation", { name: "페이지" })).toContainText("1 / 1 (대화 1개)");
});
