import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";
import { ask, LONG_QUESTION } from "./ask";
import { testDatabaseUrl } from "./usage";

const DOOMED = "http://localhost:3102";

test("답을 만들던 서버가 죽으면 실행 중으로 남지 않고 실패로 바뀌며, 다시 질문할 수 있다", async ({ page }) => {
  // 잠금이 만료되는 15초를 기다린다
  test.setTimeout(60_000);
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3102"], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl(), FAKE_AI: "1" },
    stdio: "ignore",
  });
  try {
    await expect(async () => expect((await page.request.get(DOOMED)).ok()).toBe(true)).toPass();
    const threadId = crypto.randomUUID();
    const asking = page.request.post(`${DOOMED}/api/chat`, { data: { threadId, question: LONG_QUESTION, nickname: "테스트" } }).catch(() => null);

    // 다른 서버에서 실행 기록을 보고 있는 동안 죽인다
    await page.goto("/traces");
    await expect(async () => {
      await page.reload();
      // 왼쪽 메뉴의 지난 대화에도 같은 이름의 링크가 있다
      await page.getByRole("main").getByRole("link", { name: /천천히 이번 주말에/ }).first().click({ timeout: 1000 });
    }).toPass();
    const article = page.getByRole("article");
    await expect(article).toContainText("판단과 답변");
    await expect(article).toContainText("실행 중");
    server.kill("SIGKILL");
    await asking;

    // 새로고침하지 않아도 바뀐다
    await expect(article).not.toContainText("실행 중", { timeout: 25_000 });
    await expect(article).toContainText("실패");
    await expect(article).toContainText("서버가 멈췄거나 기록을 저장하지 못해 여기서 끊겼어요.");

    await page.goto(`/chat/${threadId}`);
    const log = page.getByRole("log");
    await expect(log).toContainText(LONG_QUESTION);
    await expect(log.getByRole("alert")).toBeVisible();
    await ask(page, "안녕하세요");
    await expect(log).toContainText("‘안녕하세요’에 대한 답이에요.");
  } finally {
    server.kill("SIGKILL");
  }
});
