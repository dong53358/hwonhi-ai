import { MemorySaver } from "@langchain/langgraph";
import { afterEach, expect, test, vi } from "vitest";
import { createSupport } from "@/server/agent/support";
import * as tools from "@/server/agent/tools";
import type { Rewind } from "@/shared/chat";
import type { NewSpan, NewTrace, SpanPatch, TracePatch, TraceStore } from "./store";

type Span = NewSpan & SpanPatch;

function openThread(overrides: Partial<TraceStore> = {}) {
  const traces: (NewTrace & TracePatch)[] = [];
  const spans: Span[] = [];
  const store: TraceStore = {
    findWaitingTrace: async (threadId) =>
      traces.find((t) => t.threadId === threadId && t.status === "waiting")?.id ?? null,
    insertTrace: async (trace) => traces.push({ ...trace }),
    updateTrace: async (id, patch) => Object.assign(traces.find((t) => t.id === id)!, patch),
    insertSpan: async (span) => spans.push({ ...span }),
    updateSpan: async (id, patch) => Object.assign(spans.find((s) => s.id === id)!, patch),
    ...overrides,
  };
  const support = createSupport(new MemorySaver(), store);
  const threadId = crypto.randomUUID();
  return {
    traces,
    spans,
    ask: (question: string, rewind?: Rewind, nickname?: string) => support.ask(threadId, question, { nickname, rewind }),
    decide: (approved: boolean) => support.decide(threadId, approved),
    labels: () => spans.map((s) => `${s.kind} ${s.name} ${s.status}`),
    find: (kind: Span["kind"], name: string) => spans.find((s) => s.kind === kind && s.name === name)!,
  };
}

afterEach(() => vi.restoreAllMocks());

test("노드, 도구, 분기를 트리로 저장하고 내부 단계는 뺀다", async () => {
  const { ask, spans, labels, find } = openThread();
  await ask("주문 1001 어디쯤 왔어요?");

  expect(labels()).toEqual([
    "node classify success",
    "branch classify success",
    "node lookupOrder success",
    "tool getOrder success",
    "branch lookupOrder success",
    "node reply success",
  ]);
  expect(find("tool", "getOrder").parentId).toBe(find("node", "lookupOrder").id);
  expect(find("branch", "classify").parentId).toBe(find("node", "classify").id);
  // 노드끼리는 같은 최상위 실행을 부모로 둔다
  expect(new Set(spans.filter((s) => s.kind === "node").map((s) => s.parentId)).size).toBe(1);
  expect(spans.every((s) => s.endedAt! >= s.startedAt)).toBe(true);
});

test("받은 값, 내보낸 값, 고른 길을 저장한다", async () => {
  const { ask, find } = openThread();
  await ask("주문 1001 어디쯤 왔어요?");

  expect(find("node", "classify")).toMatchObject({
    step: 1,
    input: { question: "주문 1001 어디쯤 왔어요?", intent: null },
    output: { intent: "order", orderId: "1001" },
  });
  expect(find("branch", "classify").output).toEqual({ output: "lookupOrder" });
  expect(find("tool", "getOrder")).toMatchObject({
    input: { orderId: "1001" },
    output: { product: "무선 키보드" },
  });
});

test("승인 대기는 에러가 아니라 waiting으로 저장한다", async () => {
  const { ask, traces, find } = openThread();
  const result = await ask("주문 1002 환불해 주세요");

  expect(result).toMatchObject({ status: "waiting", approval: { orderId: "1002", amount: 89000 } });
  expect(traces).toMatchObject([{ status: "waiting", answer: null, endedAt: null }]);
  const waiting = find("node", "waitForApproval");
  expect(waiting).toMatchObject({ status: "waiting", output: { type: "refund", orderId: "1002" } });
  expect(waiting.error).toBeUndefined();
});

test("재개하면 같은 trace에 이어서 저장하고, 대기와 재개를 따로 남긴다", async () => {
  const { ask, decide, traces, spans } = openThread();
  const asked = await ask("주문 1002 환불해 주세요");
  const decided = await decide(true);

  expect(decided).toMatchObject({ status: "success", traceId: asked.traceId, answer: "운동화 89,000원을 환불했어요." });
  expect(traces).toHaveLength(1);
  expect(traces[0]).toMatchObject({ status: "success", answer: "운동화 89,000원을 환불했어요." });
  expect(traces[0].endedAt).toBeInstanceOf(Date);
  expect(spans.every((s) => s.traceId === asked.traceId)).toBe(true);
  expect(spans.filter((s) => s.kind === "node" && s.name === "waitForApproval").map((s) => s.status)).toEqual([
    "waiting",
    "success",
  ]);
});

test("노드가 처리한 도구 에러는 도구에만 남는다", async () => {
  const { ask, traces, find } = openThread();
  await ask("주문 9999 조회해 주세요");

  expect(find("tool", "getOrder")).toMatchObject({
    status: "error",
    error: "OrderNotFoundError: 주문 9999을(를) 찾을 수 없습니다.",
  });
  expect(find("node", "lookupOrder").status).toBe("success");
  expect(traces[0].status).toBe("success");
});

test("노드가 처리하지 않은 도구 에러는 도구, 노드, trace에 모두 남는다", async () => {
  vi.spyOn(tools.getOrder, "func").mockRejectedValue(new Error("연결 실패"));
  const { ask, traces, find } = openThread();
  await expect(ask("주문 1001 어디쯤 왔어요?")).rejects.toThrow("연결 실패");

  expect(find("tool", "getOrder")).toMatchObject({ status: "error", error: "Error: 연결 실패" });
  expect(find("node", "lookupOrder")).toMatchObject({ status: "error", error: "Error: 연결 실패" });
  expect(traces[0]).toMatchObject({ status: "error", answer: null });
  expect(traces[0].endedAt).toBeInstanceOf(Date);
});

test("추적 저장이 모두 실패해도 답변과 승인은 된다", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fail = async () => {
    throw new Error("DB 없음");
  };
  const { ask, decide } = openThread({
    findWaitingTrace: fail,
    insertTrace: fail,
    updateTrace: fail,
    insertSpan: fail,
    updateSpan: fail,
  });

  expect((await ask("주문 1002 환불해 주세요")).status).toBe("waiting");
  expect(await decide(true)).toMatchObject({ answer: "운동화 89,000원을 환불했어요." });
  expect(log).toHaveBeenCalled();
});

test("질문마다 닉네임을 저장하고, 실행 기록을 새로 만들어 재개해도 빠지지 않는다", async () => {
  const { ask, decide, traces } = openThread({ findWaitingTrace: async () => null });
  await ask("안녕하세요", undefined, "민수");
  await ask("주문 1002 환불해 주세요", undefined, "철수");
  await decide(true);
  expect(traces.map((t) => t.nickname)).toEqual(["민수", "철수", "철수"]);
  await ask("안녕하세요");
  expect(traces.at(-1)!.nickname).toBeNull();
});

test("승인을 두 번 보내도 환불은 한 번만 한다", async () => {
  const { ask, decide, spans } = openThread();
  await ask("주문 1002 환불해 주세요");
  const results = await Promise.allSettled([decide(true), decide(true)]);

  expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
  await expect(decide(true)).rejects.toThrow("승인을 기다리는 환불이 없어요.");
  expect(spans.filter((s) => s.name === "refundOrder")).toHaveLength(1);
});

test("승인을 기다리는 동안에는 새 질문을 받지 않는다", async () => {
  const { ask, traces } = openThread();
  await ask("주문 1002 환불해 주세요");
  await expect(ask("주문 1001 어디쯤 왔어요?")).rejects.toThrow("승인하거나 거절한 뒤");
  expect(traces).toHaveLength(1);
});

test("질문을 고치면 그 질문을 하기 전의 기억으로 돌아간다", async () => {
  const { ask, traces } = openThread();
  const first = await ask("주문 1001 어디쯤 왔어요?");
  await ask("주문 1003 어디쯤 왔어요?");

  // 두 번째 질문을 고치면 1003이 아니라 1001을 기억해야 한다
  const edited = await ask("환불해 주세요", { checkpointId: first.checkpointId });
  expect(edited).toMatchObject({ status: "success", answer: expect.stringContaining("아직 배송 중") });
  // 이어지는 질문도 고친 대화를 따른다
  expect(await ask("어디쯤 왔어요? 배송 조회")).toMatchObject({ answer: expect.stringContaining("무선 키보드") });
  // 고치기 전의 실행 기록도 남는다
  expect(traces.map((t) => t.status)).toEqual(["success", "success", "success", "success"]);
});

test("첫 질문을 고치면 아무것도 기억하지 않는다", async () => {
  const { ask } = openThread();
  await ask("주문 1001 어디쯤 왔어요?");
  expect(await ask("환불해 주세요", { checkpointId: null })).toMatchObject({ answer: "주문번호 4자리를 알려 주세요." });
});

test.each(["맨 처음", "앞 질문 뒤"])("승인을 기다리던 질문을 고치면 원래 실행은 취소된다 (%s)", async (where) => {
  const { ask, decide, traces, spans } = openThread();
  const before = where === "맨 처음" ? null : (await ask("환불 규정 알려주세요")).checkpointId;
  const waiting = await ask("주문 1002 환불해 주세요");
  const edited = await ask("주문 1001 어디쯤 왔어요?", { checkpointId: before });

  expect(edited.status).toBe("success");
  expect(traces.find((t) => t.id === waiting.traceId)).toMatchObject({ status: "canceled", endedAt: expect.any(Date) });
  // 취소된 환불은 나중에도 승인할 수 없다
  await expect(decide(true)).rejects.toThrow("승인을 기다리는 환불이 없어요.");
  expect(spans.some((s) => s.name === "refundOrder")).toBe(false);
});

test("고친 질문도 승인을 받고 환불할 수 있다", async () => {
  const { ask, decide } = openThread();
  await ask("주문 1002 환불해 주세요");
  const edited = await ask("1002 반품할게요", { checkpointId: null });
  expect(edited.status).toBe("waiting");
  expect(await decide(true)).toMatchObject({ traceId: edited.traceId, answer: "운동화 89,000원을 환불했어요." });
});

test("없는 시점으로는 되돌리지 않고, 기다리던 승인도 그대로 둔다", async () => {
  const { ask, decide, traces } = openThread();
  await ask("주문 1002 환불해 주세요");
  await expect(ask("안녕", { checkpointId: crypto.randomUUID() })).rejects.toThrow("되돌아갈 대화를 찾지 못했어요");
  expect(traces).toMatchObject([{ status: "waiting" }]);
  expect((await decide(true)).status).toBe("success");
});
