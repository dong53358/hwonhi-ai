import { expect, type Page, test } from "@playwright/test";
import { ADMIN_KEY } from "./admin-key";
import { ask, LONG_QUESTION, threadIdOf } from "./ask";

const log = (page: Page) => page.getByRole("log");
const past = (page: Page) => page.getByRole("navigation", { name: "지난 대화" });
const dialog = (page: Page) => page.getByRole("alertdialog", { name: "이 대화를 지울까요?" });

async function talk(page: Page, question: string) {
  await page.goto("/chat");
  await ask(page, question);
  await expect(log(page)).toContainText(`‘${question}’에 대한 답`);
  return threadIdOf(page);
}

async function openDialog(page: Page, title: string) {
  await page.getByRole("button", { name: `${title} 메뉴` }).click();
  await page.getByRole("menuitem", { name: "삭제" }).click();
  await expect(dialog(page)).toContainText(title);
}

test("보던 대화를 지우면 새 대화가 열리고, 목록, 주소, 실행 기록, 관리자 화면 어디에도 남지 않는다", async ({ page, browser }) => {
  const kept = await talk(page, "남길 질문");
  const id = await talk(page, "지울 질문");
  const trace = (await page.getByRole("link", { name: /실행 과정 보기/ }).getAttribute("href"))!;

  // 취소하면 그대로다
  await openDialog(page, "지울 질문");
  await dialog(page).getByRole("button", { name: "취소" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "지울 질문 메뉴" })).toBeFocused();
  await expect(log(page)).toContainText("‘지울 질문’에 대한 답");

  await openDialog(page, "지울 질문");
  await dialog(page).getByRole("button", { name: "지우기" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await expect(past(page).getByRole("listitem")).toHaveText([/남길 질문/]);

  expect((await page.request.get(`/api/chat/${id}`)).status()).toBe(404);
  expect((await page.request.get(`/api${trace}`)).status()).toBe(404);
  await page.goto(`/chat/${id}`);
  await expect(page.getByRole("heading", { name: "대화를 찾을 수 없어요" })).toBeVisible();
  // 지워도 오늘 질문한 횟수는 돌아오지 않는다
  await expect(page.getByText("오늘 질문 2/5")).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/admin/unlock");
  await admin.getByLabel("비밀 키").fill(ADMIN_KEY);
  await admin.keyboard.press("Enter");
  await expect(admin).toHaveURL(/\/traces/);
  await expect(admin.getByRole("main").getByRole("link", { name: /남길 질문/ })).toHaveCount(1);
  await expect(admin.getByRole("main")).not.toContainText("지울 질문");
  // 관리자도 남의 대화는 지우지 못한다
  expect((await admin.request.delete(`/api/chat/${kept}`)).status()).toBe(404);
  expect((await page.request.get(`/api/chat/${kept}`)).ok()).toBe(true);
});

test("다른 대화를 지우면 보던 대화는 그대로다", async ({ page }) => {
  await talk(page, "지울 질문");
  await talk(page, "보던 질문");
  await openDialog(page, "지울 질문");
  await dialog(page).getByRole("button", { name: "지우기" }).click();
  await expect(past(page).getByRole("listitem")).toHaveText([/보던 질문/]);
  await expect(log(page)).toContainText("‘보던 질문’에 대한 답");
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
});

test("답을 만드는 중에는 지우지 못한다고 알리고, 끝나면 지울 수 있다", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/chat");
  await ask(page, LONG_QUESTION);
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeEnabled();
  await openDialog(page, LONG_QUESTION);
  await dialog(page).getByRole("button", { name: "지우기" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("답변을 만들고 있어요. 답변이 끝난 뒤 지워 주세요.");
  // 창이 떠 있는 동안 뒤의 대화는 화면 읽기 프로그램에 숨겨진다
  await expect(page.getByRole("log", { includeHidden: true })).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  await dialog(page).getByRole("button", { name: "지우기" }).click();
  await expect(past(page)).toContainText("아직 지난 대화가 없어요.");
  await expect(page).toHaveURL(/\/chat$/);
});

test("좁은 화면의 메뉴에서도 지울 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await talk(page, "지울 질문");
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  await openDialog(page, "지울 질문");
  await dialog(page).getByRole("button", { name: "지우기" }).click();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
