import { expect, test } from "@playwright/test";

// 배포한 곳에서는 Vercel이 넣는 헤더다
test.use({ extraHTTPHeaders: { "x-vercel-ip-country": "DE" } });

const REGION_BLOCKED = "유럽경제지역·영국·스위스에서는 무료 AI의 약관 때문에 질문할 수 없어요.";

test("유럽에서는 화면은 보이지만 질문할 수 없고, 화면을 거치지 않아도 서버가 막는다", async ({ page }) => {
  await page.goto("/chat");
  await expect(page.getByText(REGION_BLOCKED)).toBeVisible();
  await expect(page.getByRole("button", { name: /노트북 추천해줘/ })).toBeDisabled();
  await page.getByRole("textbox", { name: "질문", exact: true }).fill("안녕하세요");
  await expect(page.getByRole("button", { name: "보내기", exact: true })).toBeDisabled();

  const threadId = crypto.randomUUID();
  const asked = await page.request.post("/api/chat", { data: { threadId, question: "몰래 보낸 질문" } });
  expect([asked.status(), await asked.json()]).toEqual([403, { error: REGION_BLOCKED }]);
  const resumed = await page.request.post("/api/chat/resume", { data: { threadId, choice: "몰래 보낸 답" } });
  expect(resumed.status()).toBe(403);
  // 막힌 질문은 대화로도 횟수로도 남지 않는다
  expect(await (await page.request.get("/api/threads")).json()).toEqual([]);
  expect(await (await page.request.get("/api/usage")).json()).toMatchObject({ used: 0, regionBlocked: true });
});
