import { expect, type Page } from "@playwright/test";

/** 답변 글자는 답변이 끝나기 전에 보이므로, 앞의 답변이 끝날 때까지 기다렸다가 질문한다 */
export async function ask(page: Page, question: string) {
  await expect(page.getByRole("button", { name: "보내기", exact: true })).toBeVisible();
  const input = page.getByRole("textbox", { name: "질문", exact: true });
  await input.fill(question);
  await input.press("Enter");
}

/** 지금 보는 대화의 ID. 질문을 보내면 주소에 생긴다. */
export async function threadIdOf(page: Page) {
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  return page.url().split("/").at(-1)!;
}
