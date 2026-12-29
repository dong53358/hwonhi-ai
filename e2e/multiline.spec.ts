import { expect, test } from "@playwright/test";

test("Shift+Enter로 줄을 바꾸면 입력칸이 6줄까지 늘어나고, Enter로 보내면 줄바꿈이 남은 채 한 줄로 돌아온다", async ({ page }) => {
  await page.goto("/chat");
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  const height = async () => (await input.boundingBox())!.height;
  await input.click();
  expect(await height()).toBe(44);

  await page.keyboard.type("첫 줄");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("둘째 줄");
  await expect(input).toHaveValue("첫 줄\n둘째 줄");
  expect(await height()).toBe(68);

  for (let i = 0; i < 8; i++) await page.keyboard.press("Shift+Enter");
  expect(await height()).toBe(164);
  await expect(page.getByRole("button", { name: "보내기", exact: true })).toBeInViewport({ ratio: 1 });

  await input.fill("첫 줄\n둘째 줄");
  await page.keyboard.press("Enter");
  const log = page.getByRole("log");
  await expect(log.getByText("첫 줄\n둘째 줄", { exact: true })).toBeVisible();
  await expect(log).toContainText("에 대한 답");
  await expect(input).toHaveValue("");
  expect(await height()).toBe(44);
});

test("한글을 조합하는 중의 Enter로는 보내지 않는다", async ({ page }) => {
  await page.goto("/chat");
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill("안녕");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await expect(input).toHaveValue("안녕");
  await expect(page.getByRole("log")).toHaveCount(0);
});
