import { expect, test } from "@playwright/test";

test("질문을 고쳐 다시 보내면 그 뒤의 대화가 지워지고 앞의 대화만 기억한다", async ({ page }) => {
  await page.goto("/chat");
  const log = page.getByRole("log");
  const input = page.getByRole("textbox", { name: "질문", exact: true });

  await input.fill("첫 번째 질문");
  await input.press("Enter");
  await expect(log).toContainText("‘첫 번째 질문’에 대한 답");
  await input.fill("두 번째 질문");
  await input.press("Enter");
  await expect(log).toContainText("두 번째 질문");

  await page.getByRole("button", { name: "수정" }).last().click();
  const editor = page.getByRole("textbox", { name: "질문 수정" });
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue("두 번째 질문");
  await editor.press("Escape");
  await expect(log).toContainText("두 번째 질문");

  // 지워진 두 번째 질문이 아니라 첫 번째 질문만 기억한다
  await page.getByRole("button", { name: "수정" }).last().click();
  await editor.fill("고친 질문");
  await editor.press("Enter");
  await expect(log).toContainText("‘고친 질문’에 대한 답이에요. 앞에서는 첫 번째 질문을(를) 물었어요.");
  await expect(log).not.toContainText("두 번째 질문");
  await expect(log).toContainText("‘첫 번째 질문’에 대한 답");
});

test("답을 기다리는 질문을 고치면 원래 실행은 취소된다", async ({ page }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: /노트북 추천해줘/ }).click();
  const card = page.getByRole("region", { name: "되묻기" });
  await expect(card).toBeVisible();

  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("textbox", { name: "질문 수정" }).fill("안녕하세요");
  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(page.getByRole("log")).toContainText("‘안녕하세요’에 대한 답");
  await expect(card).toBeHidden();

  await page.goto("/admin/traces");
  await page.getByRole("link", { name: /노트북 추천해줘/ }).first().click();
  await expect(page.getByRole("article").getByText("취소됨")).toBeVisible();
});
