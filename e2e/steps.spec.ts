import { expect, type Page, test } from "@playwright/test";

const process = (page: Page) => page.getByRole("region", { name: "답을 만든 과정" });

async function ask(page: Page, question: string) {
  await page.goto("/chat");
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill(question);
  await input.press("Enter");
}

test("실행 중인 노드와 도구를 차례로 보여주고, 끝나면 걸린 시간으로 접히며, 새로고침해도 남는다", async ({ page }) => {
  await ask(page, "천천히 전시 찾기");
  const toggle = process(page).getByRole("button");
  await expect(toggle).toContainText("무엇을 할지 고르고 있어요judge → callModel");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toContainText("“천천히 전시 찾기” 검색하고 있어요searchWeb → webSearch");
  await expect(toggle).toContainText("찾은 내용으로 답변을 쓰고 있어요reply → callModel");
  await expect(toggle).toHaveText(/^\d초 동안 작업했어요 · 웹에서 2곳을 찾아봤어요$/);
  await expect(process(page).getByRole("listitem")).toHaveCount(0);

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = process(page).getByRole("list").first();
    await expect(list).toContainText(/질문 판단.*최신 정보가 필요해요.*AI 호출.*fake-model.*웹 검색.*검색 서비스 호출.*“천천히 전시 찾기”.*첫 번째 문서.*답변 작성/);
  }
});

test("진행 중에 펼치면 답변이 끝나도 펼친 채로 있다", async ({ page }) => {
  await ask(page, "천천히 답하기");
  const toggle = process(page).getByRole("button");
  await toggle.click();
  await expect(process(page).getByRole("listitem").first()).toContainText("질문 판단");
  await expect(toggle).toHaveText(/^\d초 동안 생각했어요$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("되묻기 앞뒤의 과정을 나누고, 실패한 과정도 남긴다", async ({ page }) => {
  await ask(page, "노트북 추천해줘");
  await expect(process(page)).toHaveText(/생각하고 되물었어요/);
  await page.getByRole("button", { name: "사무용" }).click();
  await expect(process(page)).toHaveText([/생각하고 되물었어요/, /웹에서 2곳을 찾아봤어요/]);
  await page.reload();
  await expect(process(page)).toHaveText([/생각하고 되물었어요/, /웹에서 2곳을 찾아봤어요/]);

  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill("한도 초과");
  await input.press("Enter");
  await expect(page.getByRole("log").getByRole("alert")).toBeVisible();
  await expect(process(page).last()).toContainText("작업하다 멈췄어요");
});
