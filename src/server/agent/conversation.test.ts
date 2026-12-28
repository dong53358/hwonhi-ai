import { MemorySaver } from "@langchain/langgraph";
import { afterEach, expect, test, vi } from "vitest";
import type { NewSpan, TraceStore } from "@/server/tracing/store";
import type { Rewind } from "@/shared/chat";
import { createSupport } from "./support";
import * as tools from "./tools";

function openThread(overrides: Partial<TraceStore> = {}) {
  const spans: NewSpan[] = [];
  let waitingId: string | null = null;
  const store: TraceStore = {
    findWaitingTrace: async () => waitingId,
    insertTrace: async () => {},
    updateTrace: async (id, { status }) => {
      waitingId = status === "waiting" ? id : null;
    },
    insertSpan: async (span) => spans.push(span),
    updateSpan: async () => {},
    ...overrides,
  };
  const support = createSupport(new MemorySaver(), store);
  const threadId = crypto.randomUUID();
  return {
    spans,
    ask: (question: string, rewind?: Rewind, nickname?: string) => support.ask(threadId, question, { nickname, rewind }),
    decide: (approved: boolean) => support.decide(threadId, approved),
    load: () => support.load(threadId),
    questions: async () => (await support.load(threadId)).turns.map((t) => t.question),
  };
}

afterEach(() => vi.restoreAllMocks());

test("대화가 없으면 비어 있다", async () => {
  expect(await openThread().load()).toEqual({ turns: [], checkpointId: null });
});

test("질문, 답변, 실행 기록, 되돌아갈 시점을 순서대로 불러온다", async () => {
  const { ask, load } = openThread();
  const first = await ask("환불 규정 알려주세요", undefined, "민수");
  const second = await ask("주문 1001 어디쯤 왔어요?");

  expect(await load()).toEqual({
    checkpointId: second.checkpointId,
    turns: [
      {
        question: "환불 규정 알려주세요",
        nickname: "민수",
        traceId: first.traceId,
        before: null,
        approval: null,
        approved: null,
        answer: expect.stringContaining("7일 안에 환불"),
      },
      {
        question: "주문 1001 어디쯤 왔어요?",
        nickname: null,
        traceId: second.traceId,
        before: first.checkpointId,
        approval: null,
        approved: null,
        answer: expect.stringContaining("대전 물류센터"),
      },
    ],
  });
});

test.each([true, false])("승인 대기와 결정(%s)을 불러오고, 다음 질문 뒤에도 남는다", async (approved) => {
  const { ask, decide, load } = openThread();
  const approval = { type: "refund", orderId: "1002", product: "운동화", amount: 89000 };
  const waiting = await ask("주문 1002 환불해 주세요");
  expect(await load()).toMatchObject({
    checkpointId: waiting.checkpointId,
    turns: [{ traceId: waiting.traceId, approval, approved: null, answer: null }],
  });

  await decide(approved);
  const decided = { traceId: waiting.traceId, approval, approved, answer: expect.any(String) };
  expect((await load()).turns).toMatchObject([decided]);
  await ask("안녕하세요");
  expect((await load()).turns).toMatchObject([decided, { question: "안녕하세요", approval: null, approved: null }]);
});

test("질문을 고치면 그 뒤의 대화는 불러오지 않는다", async () => {
  const { ask, load, questions } = openThread();
  await ask("하나");
  await ask("둘");
  await ask("셋");

  // 불러온 대화에 있는 시점으로 고칠 수 있어야 한다
  await ask("둘 고침", { checkpointId: (await load()).turns[1].before });
  expect(await questions()).toEqual(["하나", "둘 고침"]);
  await ask("넷");
  expect(await questions()).toEqual(["하나", "둘 고침", "넷"]);
  await ask("하나 고침", { checkpointId: null });
  expect(await questions()).toEqual(["하나 고침"]);
  await ask("다섯");
  expect(await questions()).toEqual(["하나 고침", "다섯"]);
});

test("승인을 기다리던 질문을 고치면 승인 요청도 사라진다", async () => {
  const { ask, load } = openThread();
  await ask("주문 1002 환불해 주세요");
  await ask("안녕하세요", { checkpointId: null });
  expect((await load()).turns).toMatchObject([{ question: "안녕하세요", approval: null }]);
});

test("승인을 기다리는 시점으로는 되돌리지 않는다", async () => {
  const { ask, decide } = openThread();
  const waiting = await ask("주문 1002 환불해 주세요");
  await decide(false);
  await expect(ask("안녕", { checkpointId: waiting.checkpointId })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
});

test.each([[["주문 1001 어디쯤 왔어요?"]], [[]]])("실패한 질문은 빼고, 다음 질문은 그 직전에서 이어진다 (앞의 질문: %j)", async (earlier) => {
  const { ask, load, questions } = openThread();
  for (const question of earlier) await ask(question);
  const before = await load();

  vi.spyOn(tools.getOrder, "func").mockRejectedValueOnce(new Error("연결 실패"));
  await expect(ask("주문 1003 어디쯤 왔어요?")).rejects.toThrow("연결 실패");
  expect(await load()).toEqual(before);

  // 실패한 질문의 주문번호 1003을 기억하면 안 된다
  const { status, ...next } = await ask("환불해 주세요");
  expect(status).toBe("success");
  expect(next).toMatchObject({ answer: expect.stringContaining(earlier.length ? "아직 배송 중" : "주문번호 4자리") });
  expect(await questions()).toEqual([...earlier, "환불해 주세요"]);
});

test("처리 중에 불러오면 끝난 뒤의 대화를 돌려준다", async () => {
  const { ask, load } = openThread();
  const asking = ask("주문 1001 어디쯤 왔어요?");
  expect((await load()).turns).toMatchObject([{ answer: expect.stringContaining("대전 물류센터") }]);
  await asking;
});

test("멈췄던 실행 기록을 찾지 못해 새로 만들면 대화의 링크도 새 기록을 가리킨다", async () => {
  const { ask, decide, load } = openThread({ findWaitingTrace: async () => null });
  const waiting = await ask("주문 1002 환불해 주세요");
  const done = await decide(true);
  expect(done.traceId).not.toBe(waiting.traceId);
  expect((await load()).turns).toMatchObject([{ traceId: done.traceId, approved: true }]);
});

test("실행 기록에는 대화 기록의 개수만 남긴다", async () => {
  const { ask, spans } = openThread();
  await ask("하나");
  await ask("둘");
  const states = spans.filter((s) => s.kind !== "tool").map((s) => (s.input as { history: unknown }).history);
  expect(new Set(states)).toEqual(new Set(["질문 1개 (내용 생략)", "질문 2개 (내용 생략)"]));
});
