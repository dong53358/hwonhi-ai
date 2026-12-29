import { type APIRequestContext, expect, test } from "@playwright/test";
import { clearUsage } from "./usage";

async function ask(request: APIRequestContext, ...questions: string[]) {
  const threadId = crypto.randomUUID();
  for (const question of questions) {
    const response = await request.post("/api/chat", { data: { threadId, question } });
    expect(response.ok()).toBe(true);
  }
}

test("긴 대화는 접히고, 실패로 거르면 접혔던 질문이 보이며, 상세에 다녀와도 조건이 남는다", async ({ page }) => {
  await ask(page.request, "검색 실패 접기", "안녕 하나", "안녕 둘", "안녕 셋");
  await page.goto("/traces");
  const thread = page.getByRole("main").locator("section").first();
  const failed = thread.getByRole("link", { name: /^(조건에 맞음 )?검색 실패 접기/ });
  const more = thread.getByRole("button", { name: /앞의 질문 1개 더 보기/ });
  await expect(more).toContainText("실패 1건");
  await expect(failed).toHaveCount(0);
  await more.click();
  await expect(failed).toBeVisible();
  await thread.getByRole("button", { name: "앞의 질문 접기" }).click();
  await expect(failed).toHaveCount(0);

  await page.getByRole("searchbox").fill("접기");
  await page.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/q=/);
  await page.getByRole("navigation", { name: "상태" }).getByRole("link", { name: "실패" }).click();
  await expect(page).toHaveURL(/q=.*status=error/);
  await expect(page.getByText(/조건에 맞는 질문이 있는 대화 1개/)).toBeVisible();
  await expect(failed).toBeVisible();

  await failed.click();
  await page.getByRole("link", { name: /다음 질문/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("안녕 하나");
  await page.getByRole("link", { name: "← 실행 기록" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("접기");
  await expect(page).toHaveURL(/status=error/);

  await page.getByRole("link", { name: "조건 지우기" }).click();
  await expect(page).toHaveURL(/\/traces$/);
  await expect(page.getByRole("searchbox")).toHaveValue("");
});

test("날짜와 시각으로 찾는다", async ({ page }) => {
  await ask(page.request, "기간 찾기 확인");
  await page.goto("/traces?q=기간 찾기 확인");
  const row = page.getByRole("main").getByRole("link", { name: /기간 찾기 확인/ });
  await page.getByRole("button", { name: "오늘" }).click();
  await expect(page).toHaveURL(/from=/);
  await expect(row).toBeVisible();

  await page.getByLabel("시작 날짜").fill("2020-01-01");
  await page.getByLabel("끝 날짜").fill("2020-01-02");
  await page.getByLabel("끝 시각").fill("18:30");
  await page.getByRole("button", { name: "검색" }).click();
  await expect(page).toHaveURL(/from=2020-01-01T00%3A00&to=2020-01-02T18%3A30/);
  await expect(page.getByText("조건에 맞는 대화가 없어요.")).toBeVisible();

  await page.getByLabel("시작 날짜").fill("2021-01-01");
  await expect(page.getByRole("search").getByRole("alert")).toContainText("시작이 끝보다 늦어요");
});

test("대화가 20개를 넘으면 페이지를 나눈다", async ({ page }) => {
  for (let i = 1; i <= 21; i++) {
    // 한 명이 하루에 5번까지만 물을 수 있다
    if (i % 5 === 1) await clearUsage();
    await ask(page.request, `페이지 확인 ${i}번`);
  }
  await page.goto("/traces?q=페이지 확인");
  const threads = page.getByRole("main").locator("section");
  await expect(threads).toHaveCount(20);
  await expect(threads.first()).toContainText("페이지 확인 21번");
  const pages = page.getByRole("navigation", { name: "페이지" });
  await expect(pages).toContainText("1 / 2");

  await pages.getByRole("link", { name: "다음" }).click();
  await expect(threads).toHaveCount(1);
  await expect(threads).toContainText("페이지 확인 1번");
  await page.goBack();
  await expect(threads).toHaveCount(20);
});
