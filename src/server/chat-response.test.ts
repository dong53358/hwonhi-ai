import { after } from "next/server";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { readEvents } from "@/features/chat/api";
import type { ChatResult, Step } from "@/shared/chat";
import { ChatConflictError } from "./agent/thread-lock";
import { ModelUnavailableError } from "./agent/model";
import { respondToChat } from "./chat-response";

// 요청 밖에서 부르면 에러가 난다
vi.mock("next/server", () => ({ after: vi.fn() }));

const post = () => new Request("http://localhost", { method: "POST", body: "{}" });
const step: Step = { id: "1", kind: "node", name: "judge", status: "running", detail: "한글 이유", sources: null, startedAt: 0, endedAt: null };

afterEach(() => vi.restoreAllMocks());

test.each([
  [new ChatConflictError("먼저 답해 주세요."), 409, "먼저 답해 주세요."],
  [new ModelUnavailableError("오늘 쓸 수 있는 AI 사용량을 다 썼어요."), 503, "오늘 쓸 수 있는 AI 사용량을 다 썼어요."],
  // 내부 에러의 내용은 화면에 내보내지 않는다
  [new Error("API key not valid"), 500, "답변을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요."],
])("에러를 화면에 보여줄 문장으로 바꾼다: %s", async (error, status, message) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await respondToChat(post(), z.object({}), () => Promise.reject(error));
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error: message });
});

test("단계와 답변 글자는 끝나기 전에 먼저 보내고, 마지막에 결과를 보낸다", async () => {
  const result: ChatResult = { status: "success", traceId: "t", checkpointId: "c", answer: "답", sources: null, searchFailed: false };
  const work = Promise.withResolvers<ChatResult>();
  const response = await respondToChat(post(), z.object({}), (_, { onStep, onText }) => {
    onStep!(step);
    onText!("답");
    return work.promise;
  });
  const events = readEvents(response.body!);
  expect((await events.next()).value).toEqual({ type: "step", step });
  expect((await events.next()).value).toEqual({ type: "text", text: "답" });
  work.resolve(result);
  expect((await events.next()).value).toEqual({ type: "result", result });
  expect((await events.next()).done).toBe(true);
});

test("단계를 보낸 뒤에 실패하면 에러를 마지막 줄로 보낸다", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await respondToChat(post(), z.object({}), async (_, { onStep }) => {
    onStep!(step);
    throw new ModelUnavailableError("한도를 다 썼어요.");
  });
  expect(response.status).toBe(200);
  expect(await Array.fromAsync(readEvents(response.body!))).toEqual([{ type: "step", step }, { type: "error", error: "한도를 다 썼어요." }]);
});

test("받는 쪽이 떠나도 실행은 끝까지 한다", async () => {
  const left = Promise.withResolvers<void>();
  let finished = false;
  const response = await respondToChat(post(), z.object({}), async (_, { onStep }) => {
    onStep!(step);
    await left.promise;
    onStep!({ ...step, status: "success" });
    finished = true;
    return { status: "success", traceId: "t", checkpointId: "c", answer: "답", sources: null, searchFailed: false };
  });
  await response.body!.cancel();
  // 배포한 서버는 after에 넘긴 일이 끝날 때까지 멈추지 않는다
  const keepAlive = vi.mocked(after).mock.lastCall![0] as () => Promise<unknown>;
  left.resolve();
  await keepAlive();
  expect(finished).toBe(true);
});

test("한 줄이 글자 중간에서 나뉘어 와도 읽는다", async () => {
  const bytes = new TextEncoder().encode(`${JSON.stringify({ type: "step", step })}\n`);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    },
  });
  expect(await Array.fromAsync(readEvents(body))).toEqual([{ type: "step", step }]);
});
