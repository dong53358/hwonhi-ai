import { afterEach, expect, test, vi } from "vitest";
import type { ChatEvent } from "@/shared/chat";
import { sendQuestion } from "./api";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const question = { threadId: "t", question: "안녕", nickname: "민수" };

/** 이벤트를 보낸 뒤 닫거나, 닫지 않고 조용히 있는 서버 */
function serve(events: ChatEvent[], { close }: { close: boolean }) {
  vi.stubGlobal("fetch", async (_url: string, { signal }: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of events) controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
        if (close) controller.close();
        else signal!.addEventListener("abort", () => controller.error(signal!.reason));
      },
    });
    return new Response(body);
  });
}

test("결과가 오기 전에 연결이 닫히면 받던 글자까지 알리고 에러를 낸다", async () => {
  serve([{ type: "text", text: "안녕" }], { close: true });
  const onText = vi.fn();
  await expect(sendQuestion(question, { onText })).rejects.toThrow("연결이 끊겼어요");
  expect(onText).toHaveBeenCalledWith("안녕");
});

test("에러 없이 조용히 끊겨도 언젠가 끝난다", async () => {
  vi.useFakeTimers();
  serve([{ type: "text", text: "안녕" }], { close: false });
  const failure = sendQuestion(question, {}).catch((error: Error) => error.message);
  await vi.advanceTimersByTimeAsync(50_000);
  expect(await failure).toContain("연결이 끊겼어요");
});
