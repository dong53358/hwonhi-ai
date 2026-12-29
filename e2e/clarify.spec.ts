import { expect, test } from "@playwright/test";
import { ask } from "./ask";

test("되물은 질문에 답하면 검색해서 답하고, 실행 기록이 새로고침 없이 완료로 바뀐다", async ({ page, context }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: /노트북 추천해줘/ }).click();
  const card = page.getByRole("region", { name: "되묻기" });
  await expect(card).toContainText("어디에 쓸 노트북이에요?");

  // 답하기 전의 실행 기록을 다른 탭에서 연다. 최근 기록이 맨 위에 있다.
  const admin = await context.newPage();
  await admin.goto("/traces");
  await admin.getByRole("link", { name: /노트북 추천해줘/ }).first().click();
  await expect(admin.getByText("사용자의 답을 기다리는 중")).toBeVisible();

  await card.getByRole("button", { name: "게임용" }).click();
  const answer = "‘노트북 추천해줘 → 게임용’에 대한 답이에요. [1]";
  await expect(page.getByText(answer)).toBeVisible();
  await expect(card).toContainText("내 답: 게임용");
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "출처" }).getByRole("link").first()).toHaveAttribute("href", "https://example.com/1");

  // 새로고침하지 않아도 답변과 이어진 단계가 나타난다
  await expect(admin.getByText(answer)).toBeVisible({ timeout: 10_000 });
  await expect(admin.getByText("사용자의 답을 기다림")).toBeVisible();
  await expect(admin.getByRole("article")).toContainText("300 / 60");
  await admin.getByRole("button", { name: "되묻기 askUser 재개" }).click();
  await admin.getByRole("tab", { name: "바뀐 값" }).click();
  await expect(admin.getByRole("tabpanel")).toContainText(/사용자의 답.*이전.*없음.*이후.*게임용/);
  await admin.getByRole("button", { name: "AI 호출 callModel" }).last().click();
  await admin.getByRole("tab", { name: "요약" }).click();
  await expect(admin.getByRole("tabpanel")).toContainText(/모델.*fake-model.*읽은 토큰.*100.*쓴 토큰.*20/);
  await admin.getByRole("tab", { name: "받은 값" }).click();
  await expect(admin.getByRole("tabpanel")).toContainText(/지시문[^]*사용자[^]*노트북 추천해줘[^]*부른 도구: askUser[^]*도구 결과[^]*게임용[^]*부른 도구: webSearch[^]*첫 번째 문서/);

  // 답변의 링크도 같은 기록을 연다
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /실행 과정 보기/ }).click();
  await expect(await popup).toHaveURL(admin.url());
});

for (const where of ["카드", "아래 입력칸"]) {
  test(`보기에 없는 답은 ${where}에 직접 쓸 수 있다`, async ({ page }) => {
    await page.goto("/chat");
    await page.getByRole("button", { name: /노트북 추천해줘/ }).click();
    const card = page.getByRole("region", { name: "되묻기" });
    await expect(card).toBeVisible();
    if (where === "카드") {
      const own = card.getByRole("textbox", { name: "직접 입력" });
      const send = card.getByRole("button", { name: "직접 쓴 답 보내기" });
      await own.fill("  ");
      await expect(send).toBeDisabled();
      await own.fill("그림 그리는 용도");
      await send.click();
    } else {
      await ask(page, "그림 그리는 용도");
    }
    await expect(page.getByRole("log")).toContainText("‘노트북 추천해줘 → 그림 그리는 용도’에 대한 답");
    await expect(card).toContainText("내 답: 그림 그리는 용도");
    await expect(page.getByRole("button", { name: "수정" })).toHaveCount(1);
  });
}

test("검색 실패와 한도 초과를 알리고, 다음 질문을 할 수 있다", async ({ page }) => {
  await page.goto("/chat");
  const log = page.getByRole("log");
  await ask(page, "검색 실패");
  await expect(log).toContainText("웹을 검색하지 못해 AI가 알고 있는 내용으로 답했어요.");
  await expect(page.getByRole("region", { name: "출처" })).toHaveCount(0);

  await ask(page, "한도 초과");
  await expect(log.getByRole("alert")).toHaveText("오늘 쓸 수 있는 AI 사용량을 다 썼어요. 내일 다시 질문해 주세요.");
  await ask(page, "안녕하세요");
  await expect(log).toContainText("‘안녕하세요’에 대한 답");

  await page.reload();
  await expect(log).toContainText("웹을 검색하지 못해 AI가 알고 있는 내용으로 답했어요.");
});
