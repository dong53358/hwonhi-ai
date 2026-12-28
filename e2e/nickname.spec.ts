import { expect, type Page, test } from "@playwright/test";

// 다른 테스트와 달리 닉네임을 정하지 않은 브라우저로 시작한다
test.use({ storageState: { cookies: [], origins: [] } });

const nicknameInput = (page: Page) => page.getByRole("textbox", { name: "닉네임" });
const changeButton = (page: Page) => page.getByRole("button", { name: "닉네임 바꾸기" });

async function ask(page: Page, question: string) {
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill(question);
  await input.press("Enter");
  await expect(page.getByRole("link", { name: /실행 과정 보기/ })).toHaveCount(await page.getByRole("button", { name: "수정" }).count());
  await expect(page.getByRole("log")).toHaveAttribute("aria-busy", "false");
}

function failOnPageError(page: Page) {
  // hydration 에러는 화면이 멀쩡해 보여도 콘솔에 남는다
  page.on("pageerror", (error) => {
    throw error;
  });
}

test("처음에는 채워 둔 이름으로 버튼만 눌러 시작하고, 새로고침이나 새 탭에서는 다시 묻지 않는다", async ({ page, context }) => {
  failOnPageError(page);
  await page.goto("/chat");
  await expect(nicknameInput(page)).toHaveValue(/^손님 \d{4}$/);
  const suggested = await nicknameInput(page).inputValue();
  await page.getByRole("button", { name: "상담 시작" }).click();
  await expect(page.getByRole("textbox", { name: "질문", exact: true })).toBeFocused();
  await expect(changeButton(page)).toContainText(suggested);

  await page.reload();
  await expect(changeButton(page)).toContainText(suggested);
  await expect(nicknameInput(page)).toHaveCount(0);

  const other = await context.newPage();
  failOnPageError(other);
  await other.goto("/chat");
  await expect(changeButton(other)).toContainText(suggested);
  await expect(nicknameInput(other)).toHaveCount(0);
});

test("닉네임을 바꾸면 카드 제목은 마지막 이름이 되고, 상세에는 질문할 때의 이름이 남으며, 검색으로 찾는다", async ({ page }) => {
  await page.goto("/chat");
  await nicknameInput(page).fill("   ");
  await expect(page.getByRole("button", { name: "상담 시작" })).toBeDisabled();
  await nicknameInput(page).fill(" 민수 ");
  await nicknameInput(page).press("Enter");
  await ask(page, "안녕하세요 하나");

  await changeButton(page).click();
  await expect(nicknameInput(page)).toHaveValue("민수");
  await nicknameInput(page).fill("김철수");
  await page.getByRole("button", { name: "바꾸기", exact: true }).click();
  await expect(changeButton(page)).toContainText("김철수");
  await ask(page, "안녕하세요 둘");

  await page.goto("/admin/traces");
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

test("브라우저가 저장을 막아도 닉네임을 정하고 상담할 수 있다", async ({ page }) => {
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
  await page.getByRole("button", { name: "상담 시작" }).click();
  await ask(page, "환불 규정 알려주세요");
  await expect(page.getByRole("log")).toContainText("7일 안에 환불");
});

test("서버는 닉네임이 비었거나 길면 거절하고, 없으면 이름 없음으로 남긴다", async ({ page, request }) => {
  const send = (question: string, nickname?: string) =>
    request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question, nickname } });
  expect((await send("안녕하세요", "  ")).status()).toBe(400);
  expect((await send("안녕하세요", "가".repeat(21))).status()).toBe(400);
  expect((await send("닉네임 없이 질문")).ok()).toBe(true);

  await page.goto("/admin/traces?q=닉네임 없이 질문");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText("이름 없음 · 질문 1개");
  await page.getByRole("link", { name: /닉네임 없이 질문/ }).click();
  await expect(page.getByRole("article").locator("dl").first()).toContainText("이름 없음");
});
