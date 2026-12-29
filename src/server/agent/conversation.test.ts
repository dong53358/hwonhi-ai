import { MemorySaver } from "@langchain/langgraph";
import { afterEach, expect, test, vi } from "vitest";
import type { NewSpan, TraceStore } from "@/server/tracing/store";
import type { ChatListeners, Rewind } from "@/shared/chat";
import { createChat } from "./chat";
import { createFakeServices } from "./fake-services";
import { createMemoryThreadLock } from "./memory-thread-lock";
import { LockLostError } from "./thread-lock";

function openThread(overrides: Partial<TraceStore> = {}) {
  const spans: NewSpan[] = [];
  let waitingId: string | null = null;
  const store: TraceStore = {
    findWaitingTrace: async () => waitingId,
    closeBroken: async () => {},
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
  const chat = createChat(new MemorySaver(), store, { ...services, search }, createMemoryThreadLock());
  const threadId = crypto.randomUUID();
  return {
    spans,
    search,
    chat,
    threadId,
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

const NO_WEATHER = { weather: null, weatherFailed: false, pages: null };
const NO_GROUNDS = { sources: null, searchFailed: false, ...NO_WEATHER };
const CLARIFY = "노트북 추천해줘";
const SOURCES = [
  { title: "첫 번째 문서", url: "https://example.com/1" },
  { title: "두 번째 문서", url: "https://example.com/2" },
];

test("질문, 답변, 출처, 실행 기록, 되돌아갈 시점을 순서대로 불러온다", async () => {
  const { ask, load } = openThread();
  const first = await ask("서울 전시 알려줘", undefined, "민수");
  const second = await ask("안녕하세요");
  expect(first).toMatchObject({ status: "success", sources: SOURCES, searchFailed: false });

  const base = { clarification: null, choice: null, stopped: false };
  expect(await load()).toEqual({
    checkpointId: second.checkpointId,
    steps: { [first.traceId]: expect.any(Array), [second.traceId]: expect.any(Array) },
    turns: [
      {
        ...base,
        ...NO_WEATHER,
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

test("조회한 날씨는 다음 질문 뒤에도 그 답변에만 남는다", async () => {
  const { ask, load } = openThread();
  const weather = [expect.objectContaining({ place: "서울", days: expect.any(Array) })];
  expect(await ask("서울, 없는섬 날씨")).toMatchObject({ status: "success", weather, weatherFailed: true });
  await ask("안녕하세요");
  expect((await load()).turns).toMatchObject([{ weather, weatherFailed: true }, NO_WEATHER]);
});

test("읽은 문서는 그 답변에 남고, 다음 질문에서 그 문서를 다시 읽을 수 있다", async () => {
  const { ask, load } = openThread();
  const page = { title: "/docs 문서", url: "https://example.com/docs" };
  const pages = [{ ...page, result: "full" }];
  const first = await ask("https://example.com/docs 요약해줘");
  expect(first).toMatchObject({ status: "success", sources: [page], pages });
  await ask("안녕하세요");
  expect(await ask("그 문서에서 설치 방법은?")).toMatchObject({ sources: [page], pages });
  const { turns, steps } = await load();
  expect(turns).toMatchObject([{ sources: [page], pages }, { sources: null, pages: null }, { pages }]);
  expect(steps[first.traceId].filter((s) => s.name === "readPage")).toMatchObject([{ detail: "example.com" }]);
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

test.each([[["안녕하세요"]], [[]]])("실패한 질문은 다시 열 때 보여주기만 하고, 다음 질문은 그 직전에서 이어진다 (앞의 질문: %j)", async (earlier) => {
  const { ask, load, questions, search } = openThread();
  for (const question of earlier) await ask(question);
  const before = await load();

  search.mockRejectedValueOnce(new Error("버그"));
  await expect(ask("서울 전시 알려줘")).rejects.toThrow("버그");
  const { turns, checkpointId } = await load();
  expect(checkpointId).toBe(before.checkpointId);
  expect(turns.slice(0, -1)).toEqual(before.turns);
  expect(turns.at(-1)).toMatchObject({ question: "서울 전시 알려줘", answer: null, failed: true, before: before.checkpointId });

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

/** 답변 글자가 처음 오면 중단한다 */
const stopWhileWriting = (stop: () => void): ChatListeners => ({ onText: stop });
/** 그 단계가 시작하면 중단한다 */
const stopAt = (name: string) => (stop: () => void): ChatListeners => ({ onStep: (step) => step.name === name && stop() });

test("답변을 쓰다가 중단하면 그때까지 쓴 글과 출처가 남고, 다음 질문이 바로 이어진다", async () => {
  const { chat, threadId, ask, load } = openThread();
  await ask("안녕하세요");
  const texts: string[] = [];
  const stopped = await chat.ask(threadId, "서울 전시 알려줘", {
    onText: (text) => {
      if (texts.push(text) === 2) chat.stop(threadId);
    },
  });
  const answer = texts.join("");
  expect(texts).toHaveLength(2);
  expect(stopped).toMatchObject({ status: "canceled", answer, sources: SOURCES, searchFailed: false });
  expect(await load()).toMatchObject({
    checkpointId: stopped.checkpointId,
    turns: [{ question: "안녕하세요", stopped: false }, { question: "서울 전시 알려줘", answer, stopped: true, sources: SOURCES }],
  });

  expect(await ask("다음 질문")).toMatchObject({ status: "success", answer: expect.stringContaining("앞에서는 안녕하세요, 서울 전시 알려줘") });
  expect((await load()).turns).toMatchObject([{}, { answer, stopped: true }, { question: "다음 질문", stopped: false }]);
});

test.each([
  ["도구를 고르다가", ["agent"], null],
  ["검색하다가", ["agent", "useTools", "webSearch"], null],
  ["찾은 뒤에", ["agent", "useTools", "webSearch", "agent"], SOURCES],
])("쓰기 전에 중단해도 질문은 남는다: %s", async (_, path, sources) => {
  const { chat, threadId, ask, load, questions } = openThread();
  await ask("안녕하세요");
  const started: string[] = [];
  const stopped = await chat.ask(threadId, "서울 전시 알려줘", {
    onStep: ({ kind, name, status }) => {
      if (kind !== "llm" && status === "running" && started.push(name) === path.length) chat.stop(threadId);
    },
  });
  expect(started).toEqual(path);
  expect(stopped).toMatchObject({ status: "canceled", answer: "", sources, searchFailed: false });
  expect((await load()).turns).toMatchObject([{ question: "안녕하세요", stopped: false }, { question: "서울 전시 알려줘", answer: "", stopped: true }]);
  await ask("다음 질문");
  expect(await questions()).toEqual(["안녕하세요", "서울 전시 알려줘", "다음 질문"]);
});

test("실행을 시작하기도 전에 중단해도 앞의 대화를 덮어쓰지 않는다", async () => {
  const { chat, threadId, ask, load } = openThread();
  const first = await ask("안녕하세요");
  await ask("둘");
  const asking = chat.ask(threadId, "둘 고침", { rewind: { checkpointId: first.checkpointId } });
  expect(await chat.stop(threadId)).toBe(true);
  expect((await asking).status).toBe("canceled");
  expect((await load()).turns).toMatchObject([
    { question: "안녕하세요", answer: expect.stringContaining("안녕하세요"), stopped: false },
    { question: "둘 고침", answer: "", stopped: true },
  ]);
});

test.each([
  ["답변을 쓰다가", stopWhileWriting, expect.stringMatching(/./)],
  ["다시 고르다가", stopAt("agent"), ""],
  ["재개하자마자", stopAt("askUser"), ""],
])("되물은 답을 받은 뒤 중단해도 고른 답이 남고, 새 질문을 할 수 있다: %s", async (_, listen, answer) => {
  const { chat, threadId, ask, load } = openThread();
  await ask(CLARIFY);
  const stopped = await chat.choose(threadId, "사무용", listen(() => chat.stop(threadId)));
  expect(stopped).toMatchObject({ status: "canceled", answer });
  expect((await load()).turns).toMatchObject([{ choice: "사무용", answer, stopped: true }]);
  expect((await ask("다음 질문")).status).toBe("success");
});

test("중단한 질문을 고치면 중단한 답변은 사라진다", async () => {
  const { chat, threadId, ask, load } = openThread();
  await chat.ask(threadId, "하나", stopWhileWriting(() => chat.stop(threadId)));
  await ask("하나 고침", { checkpointId: (await load()).turns[0].before });
  expect((await load()).turns).toMatchObject([{ question: "하나 고침", stopped: false }]);
});

test("처리 중인 질문이 없으면 중단할 것이 없다", async () => {
  const { chat, threadId, ask, load } = openThread();
  await ask("안녕하세요");
  expect(await chat.stop(threadId)).toBe(false);
  expect((await load()).turns).toMatchObject([{ stopped: false }]);
});

test("상태 저장이 느려도, 답변을 쓰다 중단하면 찾은 출처가 남는다", async () => {
  const put = MemorySaver.prototype.put;
  vi.spyOn(MemorySaver.prototype, "put").mockImplementation(async function (this: MemorySaver, ...args) {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return put.apply(this, args);
  });
  const { chat, threadId, load } = openThread();
  await chat.ask(threadId, "서울 전시 알려줘", { onText: () => chat.stop(threadId) });
  expect((await load()).turns).toMatchObject([{ stopped: true, sources: SOURCES }]);
});

test("잠금을 잃으면 쓰던 글을 대화에 저장하지 않고, 하던 단계와 실행 기록을 실패로 남긴다", async () => {
  const saver = new MemorySaver();
  const spans = new Map<string, NewSpan>();
  const statuses: unknown[] = [];
  const store: TraceStore = {
    findWaitingTrace: async () => null,
    closeBroken: async () => {},
    listSpans: async () => [],
    insertTrace: async () => {},
    updateTrace: async (_, { status }) => statuses.push(status),
    insertSpan: async (span) => spans.set(span.id, { ...span }),
    updateSpan: async (id, patch) => Object.assign(spans.get(id)!, patch),
  };
  const controller = new AbortController();
  const lock = { ...createMemoryThreadLock(), run: <T>(_: string, work: (signal: AbortSignal) => Promise<T>) => work(controller.signal) };
  const chat = createChat(saver, store, createFakeServices(), lock);

  const asking = chat.ask("lost", "안녕하세요", { onText: () => controller.abort(new LockLostError()) });
  await expect(asking).rejects.toThrow(LockLostError);
  expect((await chat.load("lost")).turns).toMatchObject([{ question: "안녕하세요", answer: null, failed: true }]);
  expect(statuses).toEqual(["error"]);
  expect([...spans.values()].filter((s) => s.name === "agent" || s.endedAt === undefined)).toMatchObject([{ name: "agent", status: "error" }]);
});

test("대화가 없는 대화방의 질문을 받지 않으면 정리하게 알리고, 대화가 있으면 그대로 둔다", async () => {
  const { chat, threadId, ask, questions } = openThread();
  const onRejected = vi.fn(async () => {});
  const missing = { checkpointId: crypto.randomUUID() };
  await expect(chat.ask(threadId, "없는 시점", { rewind: missing, onRejected })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
  expect(onRejected).toHaveBeenCalledTimes(1);

  const onAccepted = async () => {
    throw new Error("한도 초과");
  };
  await expect(chat.ask(threadId, "막힌 질문", { onAccepted, onRejected })).rejects.toThrow("한도 초과");
  expect(onRejected).toHaveBeenCalledTimes(2);

  await ask("안녕하세요");
  await expect(chat.ask(threadId, "없는 시점", { rewind: missing, onRejected })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
  expect(onRejected).toHaveBeenCalledTimes(2);
  expect(await questions()).toEqual(["안녕하세요"]);
});
