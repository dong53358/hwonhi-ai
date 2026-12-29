import { expect, type Page, test } from "@playwright/test";
import { ask as send } from "./ask";

// 다른 테스트와 달리 닉네임을 정하지 않은 브라우저로 시작한다
test.use({ storageState: { cookies: [], origins: [] } });

const nicknameInput = (page: Page) => page.getByRole("textbox", { name: "닉네임" });
const changeButton = (page: Page) => page.getByRole("button", { name: "닉네임 바꾸기" });

function failOnPageError(page: Page) {
  // hydration 에러는 화면이 멀쩡해 보여도 콘솔에 남는다
  page.on("pageerror", (error) => {
    throw error;
  });
}

async function ask(page: Page, question: string) {
  await send(page, question);
  await expect(page.getByRole("link", { name: /실행 과정 보기/ })).toHaveCount(await page.getByRole("button", { name: "수정" }).count());
  await expect(page.getByRole("log")).toHaveAttribute("aria-busy", "false");
}

test("처음 열면 이름을 묻지 않고 지어 주고, 새로고침이나 새 탭에서도 그대로 쓴다", async ({ page, context }) => {
  failOnPageError(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await expect(changeButton(page)).toContainText(/손님 \d{4}/);
  const suggested = (await changeButton(page).textContent())!.match(/손님 \d{4}/)![0];
  await ask(page, "안녕하세요 처음");

  await page.reload();
  await expect(changeButton(page)).toContainText(suggested);
  await page.goto("/traces");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(`${suggested} · 질문 1개`);

  const other = await context.newPage();
  failOnPageError(other);
  await other.goto("/chat");
  await expect(changeButton(other)).toContainText(suggested);
});

test("닉네임을 바꾸면 카드 제목은 마지막 이름이 되고, 상세에는 질문할 때의 이름이 남으며, 검색으로 찾는다", async ({ page }) => {
  await page.goto("/chat");
  await changeButton(page).click();
  await nicknameInput(page).fill("   ");
  await expect(page.getByRole("button", { name: "바꾸기", exact: true })).toBeDisabled();
  await nicknameInput(page).fill(" 민수 ");
  await nicknameInput(page).press("Enter");
  await expect(changeButton(page)).toContainText("민수");
  await ask(page, "안녕하세요 하나");

  await changeButton(page).click();
  await expect(nicknameInput(page)).toHaveValue("민수");
  await nicknameInput(page).fill("김철수");
  await page.getByRole("button", { name: "바꾸기", exact: true }).click();
  await expect(changeButton(page)).toContainText("김철수");
  await ask(page, "안녕하세요 둘");

  await page.goto("/traces");
  await page.getByRole("searchbox").fill("김철수");
  await page.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/q=/);
  const threads = page.getByRole("main").locator("section");
  await expect(threads).toHaveCount(1);
  await expect(threads.getByRole("heading")).toHaveText("김철수 · 질문 2개");

  const fact = page.getByRole("article").locator("dl > div").filter({ hasText: "닉네임" });
  await threads.getByRole("link", { name: /안녕하세요 둘/ }).click();
  await expect(fact).toContainText("김철수");
  await page.getByRole("link", { name: /이전 질문/ }).click();
  await expect(fact).toContainText("민수");
});

test("브라우저가 저장을 막아도 대화할 수 있다", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("막힘", "SecurityError");
        },
      });
    }
  });
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(page.getByRole("log")).toContainText("‘안녕하세요’에 대한 답");
});

test("서버는 닉네임이 비었거나 길면 거절하고, 없으면 이름 없음으로 남긴다", async ({ page }) => {
  const send = (question: string, nickname?: string) =>
    page.request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question, nickname } });
  expect((await send("안녕하세요", "  ")).status()).toBe(400);
  expect((await send("안녕하세요", "가".repeat(21))).status()).toBe(400);
  expect((await send("닉네임 없이 질문")).ok()).toBe(true);

  await page.goto("/traces?q=닉네임 없이 질문");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText("이름 없음 · 질문 1개");
  await page.getByRole("main").getByRole("link", { name: /닉네임 없이 질문/ }).click();
  await expect(page.getByRole("article").locator("dl").first()).toContainText("이름 없음");
});
