import { expect, type Page, test } from "@playwright/test";
import { ask, threadIdOf } from "./ask";

const log = (page: Page) => page.getByRole("log");
const card = (page: Page) => page.getByRole("region", { name: "되묻기" });

const past = (page: Page) => page.getByRole("navigation", { name: "지난 대화" });

test("답하지 않고 떠난 대화를 새 탭의 지난 대화에서 열어 이어서 처리한다", async ({ page, context }) => {
  await page.goto("/chat");
  await expect(past(page)).toContainText("아직 지난 대화가 없어요.");
  await ask(page, "노트북 추천해줘");
  await expect(card(page)).toBeVisible();
  await page.getByRole("link", { name: "새 대화" }).click();
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.close();

  const other = await context.newPage();
  await other.goto("/chat");
  const items = past(other).getByRole("listitem");
  // 최근에 질문한 대화가 위에 있다
  await expect(items).toContainText([/안녕하세요/, /노트북 추천해줘.*응답 대기/]);
  await items.nth(1).getByRole("link").click();
  await card(other).getByRole("button", { name: "사무용" }).click();
  await expect(log(other)).toContainText("→ 사무용’에 대한 답");

  const reopened = past(other).getByRole("listitem");
  await expect(reopened.nth(1).getByRole("link")).toHaveAttribute("aria-current", "page");
  await expect(reopened.nth(1)).not.toContainText("응답 대기");
  await reopened.nth(0).getByRole("link").click();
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
  await menu.getByRole("link", { name: "새 대화" }).click();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();

  await menu.getByRole("link", { name: "실행 기록" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await past(page).getByRole("link", { name: /안녕하세요/ }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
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

test("답변을 받는 중에 다른 대화로 옮겨도 섞이지 않고, 돌아오면 완성된 답변이 보인다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "천천히 답하기");
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeEnabled();
  const slow = await threadIdOf(page);
  await page.getByRole("link", { name: "새 대화" }).click();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");

  // 서버는 떠난 대화의 답변이 끝난 뒤에 응답한다
  expect(await (await page.request.get(`/api/chat/${slow}`)).text()).toContain("‘천천히 답하기’에 대한 답");
  await ask(page, "두 번째 질문");
  await expect(log(page)).toContainText("‘두 번째 질문’에 대한 답");
  await expect(log(page)).not.toContainText("천천히");
  // 다음 질문을 이을 위치도 떠난 대화의 것으로 바뀌지 않는다
  await page.getByRole("button", { name: "수정" }).last().click();
  await page.getByRole("textbox", { name: "질문 수정" }).fill("고친 질문");
  await page.getByRole("textbox", { name: "질문 수정" }).press("Enter");
  await expect(log(page)).toContainText("‘고친 질문’에 대한 답이에요. 앞에서는 안녕하세요을(를) 물었어요.");

  await past(page).getByRole("link", { name: /천천히 답하기/ }).click();
  await expect(log(page)).toContainText("‘천천히 답하기’에 대한 답");
  await expect(log(page)).not.toContainText("안녕하세요");
});

test("답변을 받는 중인 대화로 돌아오면 기다리지 않고 바로 보이고, 이어서 받는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await ask(page, "천천히 답하기");
  // 서버가 첫 소식을 보내기 전에 떠났다가 바로 돌아온다
  await page.getByRole("link", { name: "새 대화" }).click();
  await past(page).getByRole("link", { name: /안녕하세요/ }).click();
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답", { timeout: 1000 });
  await expect(log(page)).toContainText("천천히 답하기", { timeout: 1000 });
  await expect(log(page)).not.toContainText("‘천천히 답하기’에 대한 답");
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeVisible();
  // 실행 기록 화면에 다녀와도 이어서 받는다
  await page.getByRole("navigation", { name: "메뉴", exact: true }).getByRole("link", { name: "실행 기록" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("실행 기록");
  await past(page).getByRole("link", { name: /안녕하세요/ }).click();
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeVisible({ timeout: 1000 });
  await expect(log(page)).toContainText("‘천천히 답하기’에 대한 답이에요.", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "보내기" })).toBeVisible();
});

test("새로고침하고 답변을 기다리다 새 대화를 눌러도 덮어쓰지 않는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "천천히 답하기");
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeEnabled();
  const slow = await threadIdOf(page);
  await page.reload();
  await expect(page.getByText("대화를 불러오고 있어요…")).toBeVisible();
  await page.getByRole("link", { name: "새 대화" }).click();
  await page.request.get(`/api/chat/${slow}`);
  await page.waitForTimeout(500);
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
  await expect(log(page)).toHaveCount(0);
});

test("떠난 사이 실패한 질문도 이유와 함께 남고, 다음 질문은 이어진다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "한도 초과");
  await page.getByRole("link", { name: "새 대화" }).click();
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await past(page).getByRole("link", { name: /한도 초과/ }).click();
  await expect(log(page).getByRole("alert")).toContainText("오늘 쓸 수 있는 AI 사용량을 다 썼어요");
  // 새로고침하면 이유는 몰라도 실패했다는 것은 보인다
  await page.reload();
  await expect(log(page)).toContainText("한도 초과");
  await expect(log(page).getByRole("alert")).toContainText("답변을 만들지 못했어요");
  await ask(page, "두 번째 질문");
  await expect(log(page)).toContainText("‘두 번째 질문’에 대한 답이에요.");
  await expect(past(page).getByRole("listitem").first()).toContainText("두 번째 질문");
});

test("목록은 서버에 있어, 브라우저에 저장한 값을 지워도 남는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.evaluate(() => {
    localStorage.removeItem("hwonhi:pastThreads");
    sessionStorage.clear();
  });
  await page.route("**/api/threads", (route) => route.abort());
  await page.reload();
  await expect(past(page)).toContainText("지난 대화를 불러오지 못했어요.");
  await page.unroute("**/api/threads");
  await past(page).getByRole("button", { name: "다시 불러오기" }).click();
  await past(page).getByRole("link", { name: /안녕하세요/ }).click();
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
});

test("로고를 누르면 첫 화면으로 가고, 뒤로 가면 보던 대화가, 대화 시작하기를 누르면 새 대화가 열린다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "안녕하세요");
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.getByRole("link", { name: "훤히" }).click();
  await expect(page).toHaveURL(/:3100\/$/);
  await page.goBack();
  await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  await page.goForward();
  await page.getByRole("link", { name: "대화 시작하기" }).click();
  await expect(page.getByRole("heading", { name: "무엇이 궁금하세요?" })).toBeVisible();
});

test("대화마다 주소가 있어, 뒤로 가기로 오가고 새 탭에서도 열린다", async ({ page, context }) => {
  await page.goto("/chat");
  await ask(page, "첫 번째 질문");
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  const first = page.url();
  // 이어서 질문해도 주소는 그대로다
  await ask(page, "이어지는 질문");
  await expect(log(page)).toContainText("‘이어지는 질문’에 대한 답");
  expect(page.url()).toBe(first);

  await page.getByRole("link", { name: "새 대화" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole("textbox", { name: "질문", exact: true })).toBeFocused();
  await ask(page, "다른 대화");
  await expect(log(page)).toContainText("‘다른 대화’에 대한 답");
  const second = page.url();
  expect(second).not.toBe(first);

  await page.goBack();
  await expect(page).toHaveURL(first);
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  await expect(log(page)).not.toContainText("다른 대화");
  await page.goForward();
  await expect(page).toHaveURL(second);
  await expect(log(page)).toContainText("‘다른 대화’에 대한 답");
  await expect(log(page)).not.toContainText("첫 번째 질문");

  const other = await context.newPage();
  await other.goto(first);
  await expect(log(other)).toContainText("‘이어지는 질문’에 대한 답");
});

test("없거나 잘못된 대화 주소는 찾을 수 없다고 알리고, 새 대화를 시작할 수 있다", async ({ page }) => {
  for (const id of [crypto.randomUUID(), "wrong"]) {
    await page.goto(`/chat/${id}`);
    await expect(page.getByRole("heading", { name: "대화를 찾을 수 없어요" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "질문", exact: true })).toBeDisabled();
    await page.getByRole("link", { name: "새 대화 시작하기" }).click();
    await ask(page, "안녕하세요");
    await expect(log(page)).toContainText("‘안녕하세요’에 대한 답");
  }
});

test("한 페이지뿐이어도 전체 개수와 페이지를 보여준다", async ({ page }) => {
  await page.request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question: "목록이 하나뿐일 때" } });
  await page.goto("/traces?q=목록이 하나뿐일 때");
  await expect(page.getByRole("navigation", { name: "페이지" })).toContainText("1 / 1 (대화 1개)");
});
