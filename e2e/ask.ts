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

/** 중단은 최대 1초 뒤에 전해지므로, 그동안 가짜 답변이 끝부분까지 나오지 않게 길게 묻는다 */
export const LONG_QUESTION =
  "천천히 이번 주말에 서울에서 아이와 함께 볼 만한 전시 찾기, 지하철역에서 가깝고 비가 와도 괜찮고 예약하지 않아도 들어갈 수 있고 두 시간 안에 다 볼 수 있는 곳";
