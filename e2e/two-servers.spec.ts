import { expect, type Page, test } from "@playwright/test";
import { ask, LONG_QUESTION, threadIdOf } from "./ask";

// 배포하면 요청마다 다른 서버가 받을 수 있다. scripts/e2e-server.mjs가 같은 DB를 쓰는 서버를 하나 더 띄운다.
// 쿠키는 포트를 가리지 않으므로 두 서버는 같은 방문자로 본다.
const OTHER = "http://localhost:3101";
const log = (page: Page) => page.getByRole("log");

test.beforeEach(async ({ request }) => {
  await expect(async () => expect((await request.get(OTHER)).ok()).toBe(true)).toPass();
});

test("답을 만드는 서버가 아닌 서버에 중단을 요청해도 멈추고, 쓴 데까지 남는다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, LONG_QUESTION);
  await expect(log(page)).toContainText("‘천천히", { timeout: 15_000 });
  const threadId = await threadIdOf(page);

  // 처리하는 동안에는 다른 서버도 같은 대화방의 질문을 받지 않는다
  const again = await page.request.post(`${OTHER}/api/chat`, { data: { threadId, question: "끼어들기" } });
  expect(again.status()).toBe(409);

  const stop = await page.request.post(`${OTHER}/api/chat/stop`, { data: { threadId } });
  expect(await stop.json()).toEqual({ stopped: true });
  await expect(log(page)).toContainText("중단함");
  await expect(log(page)).not.toContainText("대한 답이에요");
});

test("다른 서버에서 대화를 열어도 답변이 끝날 때까지 기다렸다가 보여준다", async ({ page }) => {
  await page.goto("/chat");
  await ask(page, "천천히 답하기");
  const threadId = await threadIdOf(page);
  await expect(page.getByRole("button", { name: "중단", exact: true })).toBeEnabled();

  const loaded = await page.request.get(`${OTHER}/api/chat/${threadId}`);
  expect((await loaded.json()).turns).toMatchObject([{ question: "천천히 답하기", answer: "‘천천히 답하기’에 대한 답이에요." }]);
});
