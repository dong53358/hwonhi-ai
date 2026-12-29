import { expect, type Page, test } from "@playwright/test";
import { ask } from "./ask";
import { clearUsage, fillTotal } from "./usage";

const log = (page: Page) => page.getByRole("log");
const usage = (page: Page) => page.getByRole("main").locator("..").getByRole("status");
const input = (page: Page) => page.getByRole("textbox", { name: "질문", exact: true });
const send = (page: Page, question: string) => page.request.post("/api/chat", { data: { threadId: crypto.randomUUID(), question } });

test.afterEach(clearUsage);

test("질문할 때마다 횟수가 오르고, 5번을 다 쓰면 막히지만 되물은 질문에는 답할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await expect(usage(page)).toHaveText("오늘 질문 0/5");
  await ask(page, "안녕하세요");
  await expect(usage(page)).toHaveText("오늘 질문 1/5");
  // 실패한 질문과 고쳐서 다시 보낸 질문도 센다
  await ask(page, "한도 초과");
  await expect(log(page).getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "수정" }).last().click();
  await page.getByRole("textbox", { name: "질문 수정" }).fill("고친 질문");
  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(log(page)).toContainText("‘고친 질문’에 대한 답");
  await expect(usage(page)).toHaveText("오늘 질문 3/5");
  expect((await send(page, "다른 탭의 질문")).ok()).toBe(true);

  await ask(page, "노트북 추천해줘");
  await expect(usage(page)).toHaveText("오늘 질문 5/5 · 내일 다시 물어볼 수 있어요 · 실행 기록 보기");
  await page.getByRole("region", { name: "되묻기" }).getByRole("button", { name: "게임용" }).click();
  await expect(log(page)).toContainText("‘노트북 추천해줘 → 게임용’에 대한 답");
  await expect(usage(page)).toContainText("오늘 질문 5/5");

  // 새 질문, 예시 질문, 고치기가 모두 막히고 쓰던 글은 남는다
  await input(page).fill("여섯 번째 질문");
  await input(page).press("Enter");
  await expect(input(page)).toHaveValue("여섯 번째 질문");
  await expect(log(page)).not.toContainText("여섯 번째 질문");
  await expect(page.getByRole("button", { name: "보내기", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "수정" }).last()).toBeDisabled();
  for (const example of await page.getByRole("list", { name: "예시 질문" }).getByRole("button").all()) await expect(example).toBeDisabled();
  await page.getByRole("link", { name: "새 대화" }).click();
  await expect(page.getByRole("button", { name: /노트북 추천해줘/ })).toBeDisabled();

  // 화면을 거치지 않아도 서버가 막고, 막힌 질문은 대화로 남지 않는다
  const blocked = await send(page, "몰래 보낸 질문");
  expect([blocked.status(), await blocked.json()]).toEqual([429, { error: "오늘 질문 5번을 모두 썼어요. 내일 다시 물어볼 수 있어요." }]);
  expect(await (await page.request.get("/api/threads")).text()).not.toContain("몰래");
  await usage(page).getByRole("link", { name: "실행 기록 보기" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: /노트북 추천해줘/ })).toBeVisible();
});

test("화면이 모르는 사이에 한도가 차면, 대화와 쓰던 글을 그대로 두고 알린다", async ({ page }) => {
  await page.goto("/chat");
  await expect(usage(page)).toHaveText("오늘 질문 0/5");
  // 답변이 끝날 때 횟수를 다시 불러와 미리 알아채지 못하게 한다
  await page.route("**/api/usage", (route) => route.abort());
  await ask(page, "첫 번째 질문");
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  await fillTotal();

  // 고쳐서 다시 보내도 지워졌던 대화가 돌아온다
  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("textbox", { name: "질문 수정" }).fill("고친 질문");
  await page.unroute("**/api/usage");
  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(usage(page)).toHaveText("오늘 사이트 전체 질문이 모두 찼어요 · 내일 다시 물어볼 수 있어요 · 실행 기록 보기");
  await expect(input(page)).toHaveValue("고친 질문");
  await expect(log(page)).toContainText("‘첫 번째 질문’에 대한 답");
  await expect(log(page)).not.toContainText("고친 질문");
});

test("새 대화의 첫 질문이 막히면 질문과 이유가 남고, 풀리면 고쳐서 다시 보낼 수 있다", async ({ page }) => {
  await page.goto("/chat");
  await expect(usage(page)).toHaveText("오늘 질문 0/5");
  await fillTotal();
  await ask(page, "막힌 질문");
  await expect(log(page).getByRole("alert")).toHaveText("오늘 사이트 전체 질문이 모두 찼어요. 내일 다시 물어볼 수 있어요.");
  await expect(log(page)).toContainText("막힌 질문");
  await expect(page.getByRole("navigation", { name: "지난 대화" })).not.toContainText("막힌 질문");

  await clearUsage();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(log(page)).toContainText("‘막힌 질문’에 대한 답");
});
