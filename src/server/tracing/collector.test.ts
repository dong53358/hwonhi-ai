import { MemorySaver } from "@langchain/langgraph";
import { afterEach, expect, test, vi } from "vitest";
import { createChat } from "@/server/agent/chat";
import { createFakeServices } from "@/server/agent/fake-services";
import { createMemoryThreadLock } from "@/server/agent/memory-thread-lock";
import type { Rewind, Step } from "@/shared/chat";
import type { NewSpan, NewTrace, SpanPatch, TracePatch, TraceStore } from "./store";

type Span = NewSpan & SpanPatch;

function openThread(overrides: Partial<TraceStore> = {}) {
  const traces: (NewTrace & TracePatch)[] = [];
  const spans: Span[] = [];
  const store: TraceStore = {
    findWaitingTrace: async (threadId) =>
      traces.find((t) => t.threadId === threadId && t.status === "waiting")?.id ?? null,
    closeBroken: async () => {},
    listSpans: async (traceIds) => spans.filter((s) => traceIds.includes(s.traceId)),
    insertTrace: async (trace) => traces.push({ ...trace }),
    updateTrace: async (id, patch) => Object.assign(traces.find((t) => t.id === id)!, patch),
    insertSpan: async (span) => spans.push({ ...span }),
    updateSpan: async (id, patch) => Object.assign(spans.find((s) => s.id === id)!, patch),
    ...overrides,
  };
  const services = createFakeServices();
  const search = vi.fn(services.search);
  const chat = createChat(new MemorySaver(), store, { ...services, search }, createMemoryThreadLock());
  const threadId = crypto.randomUUID();
  return {
    traces,
    spans,
    search,
    chat,
    threadId,
    ask: (question: string, rewind?: Rewind, nickname?: string) => chat.ask(threadId, question, { nickname, rewind }),
    choose: (choice: string) => chat.choose(threadId, choice),
    labels: () => spans.map((s) => `${s.kind} ${s.name} ${s.status}`),
    find: (kind: Span["kind"], name: string) => spans.find((s) => s.kind === kind && s.name === name)!,
  };
}

afterEach(() => vi.restoreAllMocks());

const CLARIFY = "노트북 추천해줘";
const SEARCH = "서울 전시 알려줘";

test("노드, AI, 도구, 분기를 트리로 저장하고 내부 단계는 뺀다", async () => {
  const { ask, spans, labels, find } = openThread();
  await ask(SEARCH);

  expect(labels()).toEqual([
    "node agent success",
    "llm callModel success",
    "branch agent success",
    "node useTools success",
    "tool webSearch success",
    "node agent success",
    "llm callModel success",
    "branch agent success",
  ]);
  expect(find("tool", "webSearch").parentId).toBe(find("node", "useTools").id);
  expect(find("llm", "callModel").parentId).toBe(find("node", "agent").id);
  expect(find("branch", "agent").parentId).toBe(find("node", "agent").id);
  // 노드끼리는 같은 최상위 실행을 부모로 둔다
  expect(new Set(spans.filter((s) => s.kind === "node").map((s) => s.parentId)).size).toBe(1);
  expect(spans.every((s) => s.endedAt! >= s.startedAt)).toBe(true);
});

test("받은 값, 내보낸 값, 고른 길을 저장한다", async () => {
  const { ask, find } = openThread();
  await ask(SEARCH);

  const toolCalls = [{ name: "webSearch", args: { query: SEARCH } }];
  expect(find("node", "agent")).toMatchObject({ step: 1, input: { question: SEARCH, messages: [] } });
  // Gemini의 서명 같은 내부 값은 남기지 않는다
  expect(find("node", "agent").output).toEqual({ messages: [{ role: "ai", content: "", toolCalls }] });
  expect(find("llm", "callModel").output).toEqual({ text: null, toolCalls });
  expect(find("branch", "agent").output).toEqual({ output: "useTools" });
  expect(find("tool", "webSearch")).toMatchObject({
    input: { query: SEARCH },
    output: [{ title: "첫 번째 문서" }, { title: "두 번째 문서" }],
  });
});

test("AI에게 보낸 글, 받은 글, 모델, 토큰을 저장한다", async () => {
  const { ask, spans } = openThread();
  const { status, ...result } = await ask(SEARCH);
  expect(status).toBe("success");
  const reply = spans.findLast((s) => s.kind === "llm");
  expect(reply).toMatchObject({
    model: "fake-model",
    inputTokens: 100,
    outputTokens: 20,
    input: [
      { role: "system", content: expect.stringContaining("한국어 챗봇") },
      { role: "human", content: SEARCH },
      { role: "ai", content: "", toolCalls: [{ name: "webSearch", args: { query: SEARCH } }] },
      { role: "tool", content: expect.stringContaining("첫 번째 문서") },
    ],
    output: { text: (result as { answer: string }).answer },
  });
});

test("답을 기다리는 것은 에러가 아니라 waiting으로 저장한다", async () => {
  const { ask, traces, find } = openThread();
  const result = await ask(CLARIFY);

  expect(result).toMatchObject({ status: "waiting", clarification: { options: ["사무용", "게임용"] } });
  expect(traces).toMatchObject([{ status: "waiting", answer: null, endedAt: null }]);
  const waiting = find("node", "askUser");
  expect(waiting).toMatchObject({ status: "waiting", output: { prompt: "어디에 쓸 노트북이에요?" } });
  expect(waiting.error).toBeUndefined();
});

test("재개하면 같은 trace에 이어서 저장하고, 대기와 재개를 따로 남긴다", async () => {
  const { ask, choose, traces, spans } = openThread();
  const asked = await ask(CLARIFY);
  const chosen = await choose("사무용");

  expect(chosen).toMatchObject({ status: "success", traceId: asked.traceId, answer: expect.stringContaining("사무용") });
  expect(traces).toMatchObject([{ status: "success", answer: expect.stringContaining("사무용"), endedAt: expect.any(Date) }]);
  expect(spans.every((s) => s.traceId === asked.traceId)).toBe(true);
  expect(spans.filter((s) => s.kind === "node" && s.name === "askUser").map((s) => s.status)).toEqual(["waiting", "success"]);
});

test("노드가 처리한 도구 에러는 도구에만 남는다", async () => {
  const { ask, traces, find } = openThread();
  await ask("검색 실패");

  expect(find("tool", "webSearch")).toMatchObject({
    status: "error",
    error: "WebSearchError: 검색 서비스가 요청을 거절했습니다. (HTTP 432)",
  });
  expect(find("node", "useTools").status).toBe("success");
  expect(traces[0].status).toBe("success");
});

test("노드가 처리하지 않은 도구 에러는 도구, 노드, trace에 모두 남는다", async () => {
  const { ask, search, traces, find } = openThread();
  search.mockRejectedValue(new Error("버그"));
  await expect(ask(SEARCH)).rejects.toThrow("버그");

  expect(find("tool", "webSearch")).toMatchObject({ status: "error", error: "Error: 버그" });
  expect(find("node", "useTools")).toMatchObject({ status: "error", error: "Error: 버그" });
  expect(traces[0]).toMatchObject({ status: "error", answer: null, endedAt: expect.any(Date) });
});

test("한도를 넘으면 AI 단계에는 원래 에러를, 화면에는 이유를 남긴다", async () => {
  const { ask, traces, find } = openThread();
  await expect(ask("한도 초과")).rejects.toThrow("오늘 쓸 수 있는 AI 사용량을 다 썼어요");
  expect(find("llm", "callModel")).toMatchObject({ status: "error", error: "Error: quota exceeded" });
  expect(find("node", "agent").status).toBe("error");
  expect(traces[0].status).toBe("error");
});

test("추적 저장이 모두 실패해도 되묻고 답변한다", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fail = async () => {
    throw new Error("DB 없음");
  };
  const { ask, choose } = openThread({
    findWaitingTrace: fail,
    listSpans: fail,
    insertTrace: fail,
    updateTrace: fail,
    insertSpan: fail,
    updateSpan: fail,
  });

  expect((await ask(CLARIFY)).status).toBe("waiting");
  expect((await choose("사무용")).status).toBe("success");
  expect(log).toHaveBeenCalled();
});

test("질문마다 닉네임을 저장하고, 실행 기록을 새로 만들어 재개해도 빠지지 않는다", async () => {
  const { ask, choose, traces } = openThread({ findWaitingTrace: async () => null });
  await ask("안녕하세요", undefined, "민수");
  await ask(CLARIFY, undefined, "철수");
  await choose("사무용");
  expect(traces.map((t) => t.nickname)).toEqual(["민수", "철수", "철수"]);
  await ask("안녕하세요");
  expect(traces.at(-1)!.nickname).toBeNull();
});

test("보기를 두 번 눌러도 한 번만 처리한다", async () => {
  const { ask, choose, search } = openThread();
  await ask(CLARIFY);
  const results = await Promise.allSettled([choose("사무용"), choose("사무용")]);

  expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
  await expect(choose("사무용")).rejects.toThrow("답을 기다리는 질문이 없어요.");
  expect(search).toHaveBeenCalledTimes(1);
});

test("답을 기다리는 동안에는 새 질문을 받지 않는다", async () => {
  const { ask, traces } = openThread();
  await ask(CLARIFY);
  await expect(ask("안녕하세요")).rejects.toThrow("먼저 답해 주세요");
  expect(traces).toHaveLength(1);
});

test("질문을 고치면 그 질문을 하기 전의 기억으로 돌아간다", async () => {
  const { ask, traces } = openThread();
  const first = await ask("하나");
  await ask("둘");

  const edited = await ask("셋", { checkpointId: first.checkpointId });
  expect(edited).toMatchObject({ answer: "‘셋’에 대한 답이에요. 앞에서는 하나을(를) 물었어요." });
  // 이어지는 질문도 고친 대화를 따른다
  expect(await ask("넷")).toMatchObject({ answer: expect.stringContaining("앞에서는 하나, 셋을(를)") });
  // 첫 질문을 고치면 아무것도 기억하지 않는다
  expect(await ask("다섯", { checkpointId: null })).toMatchObject({ answer: "‘다섯’에 대한 답이에요." });
  // 고치기 전의 실행 기록도 남는다
  expect(traces.map((t) => t.status)).toEqual(Array(5).fill("success"));
});

test.each(["맨 처음", "앞 질문 뒤"])("답을 기다리던 질문을 고치면 원래 실행은 취소된다 (%s)", async (where) => {
  const { ask, choose, traces, search } = openThread();
  const before = where === "맨 처음" ? null : (await ask("안녕하세요")).checkpointId;
  const waiting = await ask(CLARIFY);
  const edited = await ask("다른 질문", { checkpointId: before });

  expect(edited.status).toBe("success");
  expect(traces.find((t) => t.id === waiting.traceId)).toMatchObject({ status: "canceled", endedAt: expect.any(Date) });
  // 취소된 질문에는 나중에도 답할 수 없다
  await expect(choose("사무용")).rejects.toThrow("답을 기다리는 질문이 없어요.");
  expect(search).not.toHaveBeenCalled();
});

test("고친 질문도 되묻고 이어서 답할 수 있다", async () => {
  const { ask, choose } = openThread();
  await ask(CLARIFY);
  const edited = await ask("가벼운 노트북 추천", { checkpointId: null });
  expect(edited.status).toBe("waiting");
  expect(await choose("사무용")).toMatchObject({ traceId: edited.traceId, status: "success" });
});

test("없는 시점으로는 되돌리지 않고, 되물은 질문도 그대로 둔다", async () => {
  const { ask, choose, traces } = openThread();
  await ask(CLARIFY);
  await expect(ask("안녕", { checkpointId: crypto.randomUUID() })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
  expect(traces).toMatchObject([{ status: "waiting" }]);
  expect((await choose("사무용")).status).toBe("success");
});

test("단계가 시작하고 끝날 때마다 알리고, 나중에 불러온 단계도 같다", async () => {
  const { chat, threadId } = openThread();
  const events: Step[] = [];
  const { traceId } = await chat.ask(threadId, SEARCH, { onStep: (step) => events.push(step) });

  expect(events.map((s) => `${s.kind} ${s.name} ${s.status}`)).toEqual([
    "node agent running",
    "llm callModel running",
    "llm callModel success",
    "node agent success",
    "node useTools running",
    "tool webSearch running",
    "tool webSearch success",
    "node useTools success",
    "node agent running",
    "llm callModel running",
    "llm callModel success",
    "node agent success",
  ]);
  expect(events[3].detail).toBe("고른 도구: 웹 검색");
  // 검색어는 검색하는 동안에도 보여야 한다
  expect(events[5]).toMatchObject({ detail: SEARCH, sources: null, endedAt: null });
  expect(events[6].sources).toEqual([
    { title: "첫 번째 문서", url: "https://example.com/1" },
    { title: "두 번째 문서", url: "https://example.com/2" },
  ]);
  expect(events[2].detail).toBe("fake-model · 토큰 120개");

  const last = new Map(events.map((step) => [step.id, step]));
  expect((await chat.load(threadId)).steps[traceId]).toMatchObject([...last.values()].map(({ id, status, detail }) => ({ id, status, detail })));
});

test("답변 글자는 쓰는 대로 알린다", async () => {
  const { chat, threadId } = openThread();
  const texts: string[] = [];
  const result = await chat.ask(threadId, SEARCH, { onText: (text) => texts.push(text) });
  expect(texts.length).toBeGreaterThan(3);
  expect(result).toMatchObject({ status: "success", answer: texts.join("") });
});

test("중단하면 실행 기록과 하던 단계가 취소로 남고, 쓰던 글도 남는다", async () => {
  const { chat, threadId, traces, spans, labels } = openThread();
  const events: Step[] = [];
  const { traceId } = await chat.ask(threadId, SEARCH, {
    onStep: (step) => events.push(step),
    onText: () => chat.stop(threadId),
  });
  expect(traces).toMatchObject([{ id: traceId, status: "canceled", answer: "‘서울 전", endedAt: expect.any(Date) }]);
  expect(labels().slice(-3)).toEqual(["tool webSearch success", "node agent canceled", "llm callModel canceled"]);
  expect(spans.at(-1)).toMatchObject({ output: { text: "‘서울 전" }, endedAt: expect.any(Date) });
  // 화면에도 두 단계가 끝났다고 알린다
  expect(events.slice(-2).map((s) => `${s.name} ${s.status}`).sort()).toEqual(["agent canceled", "callModel canceled"]);
});

test("검색하다 중단하면 검색 실패가 아니라 취소로 남는다", async () => {
  const { chat, threadId, traces, find, labels } = openThread();
  await chat.ask(threadId, SEARCH, { onStep: (step) => step.name === "webSearch" && chat.stop(threadId) });
  expect(traces).toMatchObject([{ status: "canceled", answer: null }]);
  expect(find("tool", "webSearch").status).toBe("canceled");
  expect(labels()).toHaveLength(5);
});
