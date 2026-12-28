import { MemorySaver } from "@langchain/langgraph";
import { afterEach, expect, test, vi } from "vitest";
import type { NewSpan, TraceStore } from "@/server/tracing/store";
import type { Rewind } from "@/shared/chat";
import { createChat } from "./chat";
import { createFakeServices } from "./fake-services";

function openThread(overrides: Partial<TraceStore> = {}) {
  const spans: NewSpan[] = [];
  let waitingId: string | null = null;
  const store: TraceStore = {
    findWaitingTrace: async () => waitingId,
    listSpans: async (traceIds) => spans.filter((s) => traceIds.includes(s.traceId)),
    insertTrace: async () => {},
    updateTrace: async (id, { status }) => {
      waitingId = status === "waiting" ? id : null;
    },
    insertSpan: async (span) => spans.push(span),
    updateSpan: async () => {},
    ...overrides,
  };
  const services = createFakeServices();
  const search = vi.fn(services.search);
  const chat = createChat(new MemorySaver(), store, { ...services, search });
  const threadId = crypto.randomUUID();
  return {
    spans,
    search,
    ask: (question: string, rewind?: Rewind, nickname?: string) => chat.ask(threadId, question, { nickname, rewind }),
    choose: (choice: string) => chat.choose(threadId, choice),
    load: () => chat.load(threadId),
    questions: async () => (await chat.load(threadId)).turns.map((t) => t.question),
  };
}

afterEach(() => vi.restoreAllMocks());

test("대화가 없으면 비어 있다", async () => {
  expect(await openThread().load()).toEqual({ turns: [], steps: {}, checkpointId: null });
});

const NO_GROUNDS = { sources: null, searchFailed: false };
const SOURCES = [
  { title: "첫 번째 문서", url: "https://example.com/1" },
  { title: "두 번째 문서", url: "https://example.com/2" },
];

test("질문, 답변, 출처, 실행 기록, 되돌아갈 시점을 순서대로 불러온다", async () => {
  const { ask, load } = openThread();
  const first = await ask("서울 전시 알려줘", undefined, "민수");
  const second = await ask("안녕하세요");
  expect(first).toMatchObject({ status: "success", sources: SOURCES, searchFailed: false });

  const base = { clarification: null, choice: null };
  expect(await load()).toEqual({
    checkpointId: second.checkpointId,
    steps: { [first.traceId]: expect.any(Array), [second.traceId]: expect.any(Array) },
    turns: [
      {
        ...base,
        question: "서울 전시 알려줘",
        nickname: "민수",
        traceId: first.traceId,
        before: null,
        answer: expect.stringContaining("서울 전시 알려줘"),
        sources: SOURCES,
        searchFailed: false,
      },
      {
        ...base,
        ...NO_GROUNDS,
        question: "안녕하세요",
        nickname: null,
        traceId: second.traceId,
        before: first.checkpointId,
        // 앞의 대화를 기억한다
        answer: expect.stringContaining("앞에서는 서울 전시 알려줘"),
      },
    ],
  });
});

test("검색에 실패한 답변이라는 것도 남는다", async () => {
  const { ask, load } = openThread();
  expect(await ask("검색 실패")).toMatchObject({ status: "success", sources: null, searchFailed: true });
  await ask("안녕하세요");
  expect((await load()).turns).toMatchObject([{ searchFailed: true }, { searchFailed: false }]);
});

test("되물은 질문과 고른 답을 불러오고, 다음 질문 뒤에도 남는다", async () => {
  const { ask, choose, load } = openThread();
  const clarification = { prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] };
  const waiting = await ask("노트북 추천해줘");
  expect(waiting).toMatchObject({ status: "waiting", clarification });
  expect(await load()).toMatchObject({
    checkpointId: waiting.checkpointId,
    turns: [{ traceId: waiting.traceId, clarification, choice: null, answer: null }],
  });

  await choose("보기에 없는 답");
  const done = { traceId: waiting.traceId, clarification, choice: "보기에 없는 답", answer: expect.stringContaining("보기에 없는 답") };
  expect((await load()).turns).toMatchObject([done]);
  await ask("안녕하세요");
  expect((await load()).turns).toMatchObject([done, { question: "안녕하세요", clarification: null, choice: null }]);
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

test("답을 기다리던 질문을 고치면 되물은 내용도 사라진다", async () => {
  const { ask, load } = openThread();
  await ask("노트북 추천해줘");
  await ask("안녕하세요", { checkpointId: null });
  expect((await load()).turns).toMatchObject([{ question: "안녕하세요", clarification: null }]);
});

test("답을 기다리는 시점으로는 되돌리지 않는다", async () => {
  const { ask, choose } = openThread();
  const waiting = await ask("노트북 추천해줘");
  await choose("사무용");
  await expect(ask("안녕", { checkpointId: waiting.checkpointId })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
});

test.each([[["안녕하세요"]], [[]]])("실패한 질문은 빼고, 다음 질문은 그 직전에서 이어진다 (앞의 질문: %j)", async (earlier) => {
  const { ask, load, questions, search } = openThread();
  for (const question of earlier) await ask(question);
  const before = await load();

  search.mockRejectedValueOnce(new Error("버그"));
  await expect(ask("서울 전시 알려줘")).rejects.toThrow("버그");
  expect(await load()).toEqual(before);

  // 실패한 질문을 기억하면 안 된다
  expect(await ask("다음 질문")).toMatchObject({ answer: expect.not.stringContaining("전시") });
  expect(await questions()).toEqual([...earlier, "다음 질문"]);
});

test("되물은 답을 받은 뒤에 실패하면 새로고침해도 다시 고를 수 있다", async () => {
  const { ask, choose, load, search } = openThread();
  await ask("안녕하세요");
  await ask("노트북 추천해줘");
  search.mockRejectedValueOnce(new Error("버그"));
  await expect(choose("사무용")).rejects.toThrow("버그");
  expect((await load()).turns).toMatchObject([{ question: "안녕하세요" }, { question: "노트북 추천해줘", choice: null, answer: null }]);
  await expect(ask("다른 질문")).rejects.toThrow("먼저 답해 주세요");

  // 다른 답으로 바꿔도 처음 고른 답이 남지 않는다
  const done = await choose("게임용");
  expect(done).toMatchObject({ status: "success", answer: expect.stringMatching(/게임용.*앞에서는 안녕하세요을/) });
  expect((await load()).turns.at(-1)).toMatchObject({ choice: "게임용", traceId: done.traceId });
  expect((await ask("다음 질문")).status).toBe("success");
});

test("처리 중에 불러오면 끝난 뒤의 대화를 돌려준다", async () => {
  const { ask, load } = openThread();
  const asking = ask("서울 전시 알려줘");
  expect((await load()).turns).toMatchObject([{ answer: expect.stringContaining("서울 전시") }]);
  await asking;
});

test("멈췄던 실행 기록을 찾지 못해 새로 만들면 대화의 링크도 새 기록을 가리킨다", async () => {
  const { ask, choose, load } = openThread({ findWaitingTrace: async () => null });
  const waiting = await ask("노트북 추천해줘");
  const done = await choose("사무용");
  expect(done.traceId).not.toBe(waiting.traceId);
  expect((await load()).turns).toMatchObject([{ traceId: done.traceId, choice: "사무용" }]);
});

test("실행 기록에는 대화 기록의 개수만 남긴다", async () => {
  const { ask, spans } = openThread();
  await ask("하나");
  await ask("둘");
  const states = spans.filter((s) => s.kind === "node" || s.kind === "branch").map((s) => (s.input as { history: unknown }).history);
  expect(new Set(states)).toEqual(new Set(["질문 1개 (내용 생략)", "질문 2개 (내용 생략)"]));
});
