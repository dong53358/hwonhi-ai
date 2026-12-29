import { expect, type Page, test } from "@playwright/test";

type FakeRecognition = {
  onstart?: () => void;
  onresult?: (event: { results: { transcript: string }[][] }) => void;
  onerror?: (event: { error: string }) => void;
  onend?: () => void;
};
type FakeWindow = Window & { voice?: FakeRecognition; SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };

/** 테스트에서는 진짜 마이크와 음성 인식 서버를 쓸 수 없어 브라우저의 음성 인식을 바꿔 끼운다 */
async function openWithFakeVoice(page: Page) {
  await page.addInitScript(() => {
    class Fake implements FakeRecognition {
      onstart?: () => void;
      onend?: () => void;
      start() {
        (window as FakeWindow).voice = this;
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    (window as FakeWindow).SpeechRecognition = Fake;
  });
  await page.goto("/chat");
}

const say = (page: Page, ...parts: string[]) =>
  page.evaluate((parts) => (window as FakeWindow).voice?.onresult?.({ results: parts.map((transcript) => [{ transcript }]) }), parts);
const end = (page: Page, error?: string) =>
  page.evaluate((error) => {
    const { voice } = window as FakeWindow;
    if (error) voice?.onerror?.({ error });
    voice?.onend?.();
  }, error);

const controls = (page: Page) => ({
  input: page.getByRole("textbox", { name: "질문", exact: true }),
  mic: page.getByRole("button", { name: "음성 입력" }),
  send: page.getByRole("button", { name: "보내기", exact: true }),
  alert: page.locator("footer").getByRole("alert"),
});

test("말한 내용이 쓰던 글 뒤에 나타나고, 직접 보내야 질문이 된다", async ({ page }) => {
  await openWithFakeVoice(page);
  const { input, mic, send, alert } = controls(page);
  await input.fill("안녕");
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "true");
  await say(page, "반가");
  await expect(input).toHaveValue("안녕 반가");
  await say(page, "반가워요", " 정말");
  await expect(input).toHaveValue("안녕 반가워요 정말");
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("log")).toHaveCount(0);

  await send.click();
  await expect(page.getByRole("log")).toContainText("‘안녕 반가워요 정말’에 대한 답");
});

test("듣는 중에 보내거나 고치거나 대화를 옮기면 늦게 온 말을 넣지 않는다", async ({ page }) => {
  await openWithFakeVoice(page);
  const { input, mic, send } = controls(page);
  await mic.click();
  await say(page, "안녕하세요");
  await send.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await say(page, "안녕하세요 늦은 말");
  await expect(page.getByRole("log")).toContainText("‘안녕하세요’에 대한 답");
  await expect(input).toHaveValue("");

  await mic.click();
  await say(page, "잘못 들은 말");
  await input.fill("고친 말");
  await say(page, "잘못 들은 말 늦은 말");
  await expect(input).toHaveValue("고친 말");

  await mic.click();
  await page.getByRole("link", { name: "새 대화" }).first().click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await say(page, "늦은 말");
  await expect(input).toHaveValue("");
});

test("500자까지만 넣고, 듣지 못한 이유를 알린다", async ({ page }) => {
  await openWithFakeVoice(page);
  const { input, mic, alert } = controls(page);
  await mic.click();
  await end(page, "not-allowed");
  await expect(alert).toContainText("마이크 권한을 확인해 주세요");
  await mic.click();
  await expect(alert).toHaveCount(0);
  await end(page);
  await expect(alert).toContainText("말소리가 들리지 않았어요");
  await mic.click();
  await say(page, "가".repeat(600));
  await expect(input).toHaveValue("가".repeat(500));
});

test("되묻기 카드에도 말해서 답하고, 두 마이크 가운데 하나만 듣는다", async ({ page }) => {
  await openWithFakeVoice(page);
  const { input, mic } = controls(page);
  await page.getByRole("button", { name: /노트북 추천해줘/ }).click();
  const card = page.getByRole("region", { name: "되묻기" });
  const own = card.getByRole("textbox", { name: "직접 입력" });
  const cardMic = card.getByRole("button", { name: "음성으로 직접 입력" });

  await mic.click();
  await say(page, "아래 칸");
  await cardMic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(cardMic).toHaveAttribute("aria-pressed", "true");
  await say(page, "그림 그리는 용도");
  await expect(own).toHaveValue("그림 그리는 용도");
  await expect(input).toHaveValue("아래 칸");

  await mic.click();
  await expect(cardMic).toHaveAttribute("aria-pressed", "false");
  await say(page, "더");
  await expect(input).toHaveValue("아래 칸 더");
  await expect(own).toHaveValue("그림 그리는 용도");

  await cardMic.click();
  await end(page, "not-allowed");
  await expect(card.getByRole("alert")).toContainText("마이크 권한을 확인해 주세요");

  await cardMic.click();
  await say(page, "이에요");
  await card.getByRole("button", { name: "직접 쓴 답 보내기" }).click();
  await expect(card).toContainText("내 답: 그림 그리는 용도 이에요");
  await expect(page.getByRole("log")).toContainText("‘노트북 추천해줘 → 그림 그리는 용도 이에요’에 대한 답");
});

test("줄을 바꾼 뒤 말하면 새 줄에서 이어 쓴다", async ({ page }) => {
  await openWithFakeVoice(page);
  const { input, mic } = controls(page);
  await input.fill("첫 줄\n");
  await mic.click();
  await say(page, "둘째 줄");
  await expect(input).toHaveValue("첫 줄\n둘째 줄");
});

test("음성 인식이 없는 브라우저에는 버튼이 없다", async ({ page }) => {
  await page.addInitScript(() => {
    (window as FakeWindow).SpeechRecognition = undefined;
    (window as FakeWindow).webkitSpeechRecognition = undefined;
  });
  await page.goto("/chat");
  // 브라우저가 화면을 넘겨받은 뒤에 확인한다
  await expect(page.getByRole("status").filter({ hasText: "오늘 질문" })).toBeVisible();
  await expect(controls(page).mic).toHaveCount(0);
});
