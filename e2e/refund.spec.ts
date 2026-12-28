import { expect, test } from "@playwright/test";

test("환불을 승인하면 답변이 나오고, 실행 기록이 새로고침 없이 완료로 바뀐다", async ({ page, context }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: /주문 1002 환불해 주세요/ }).click();
  const approval = page.getByRole("region", { name: "환불 승인" });
  await expect(approval).toContainText("89,000원");

  // 승인하기 전의 실행 기록을 다른 탭에서 연다. 최근 기록이 맨 위에 있다.
  const admin = await context.newPage();
  await admin.goto("/admin/traces");
  await admin.getByRole("link", { name: /주문 1002 환불해 주세요/ }).first().click();
  await expect(admin.getByText("사람의 승인을 기다리는 중")).toBeVisible();

  await approval.getByRole("button", { name: "승인" }).click();
  await expect(page.getByText("운동화 89,000원을 환불했어요.")).toBeVisible();

  // 새로고침하지 않아도 답변과 이어진 단계가 나타난다
  await expect(admin.getByText("운동화 89,000원을 환불했어요.")).toBeVisible({ timeout: 10_000 });
  await expect(admin.getByText("사람의 승인을 기다림")).toBeVisible();
  await admin.getByRole("button", { name: "환불 처리 processRefund" }).click();
  await admin.getByRole("tab", { name: "바뀐 값" }).click();
  await expect(admin.getByRole("tabpanel")).toContainText(/환불 여부.*이전.*없음.*이후.*true/);

  // 답변의 링크도 같은 기록을 연다
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /실행 과정 보기/ }).click();
  await expect(await popup).toHaveURL(admin.url());
});
