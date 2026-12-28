import { expect, test } from "@playwright/test";

test("질문을 고쳐 다시 보내면 그 뒤의 대화가 지워지고 앞의 대화만 기억한다", async ({ page }) => {
  await page.goto("/chat");
  const log = page.getByRole("log");
  const input = page.getByRole("textbox", { name: "질문", exact: true });

  await input.fill("주문 1001 어디쯤 왔어요?");
  await input.press("Enter");
  await expect(log).toContainText("대전 물류센터");
  await input.fill("주문 1003 어디쯤 왔어요?");
  await input.press("Enter");
  await expect(log).toContainText("텀블러");

  await page.getByRole("button", { name: "수정" }).last().click();
  const editor = page.getByRole("textbox", { name: "질문 수정" });
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue("주문 1003 어디쯤 왔어요?");
  await editor.press("Escape");
  await expect(log).toContainText("텀블러");

  // 주문번호 없이 물으면 지워진 1003이 아니라 앞에서 물은 1001로 답한다
  await page.getByRole("button", { name: "수정" }).last().click();
  await editor.fill("환불해 주세요");
  await editor.press("Enter");
  await expect(log).toContainText("아직 배송 중이라 환불할 수 없어요");
  await expect(log).not.toContainText("텀블러");
  await expect(log).toContainText("대전 물류센터");
});

test("승인을 기다리는 질문을 고치면 원래 실행은 취소된다", async ({ page }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: /주문 1002 환불해 주세요/ }).click();
  const approval = page.getByRole("region", { name: "환불 승인" });
  await expect(approval).toBeVisible();

  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("textbox", { name: "질문 수정" }).fill("환불 규정 알려주세요");
  await page.getByRole("button", { name: "다시 보내기" }).click();
  await expect(page.getByRole("log")).toContainText("7일 안에 환불을 신청할 수 있어요");
  await expect(approval).toBeHidden();

  await page.goto("/admin/traces");
  await page.getByRole("link", { name: /주문 1002 환불해 주세요/ }).first().click();
  await expect(page.getByRole("article").getByText("취소됨")).toBeVisible();
});
