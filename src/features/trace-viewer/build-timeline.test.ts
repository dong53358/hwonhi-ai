import { expect, test } from "vitest";
import type { TraceDetail } from "@/server/tracing/queries";
import { branchTarget, buildTimeline } from "./build-timeline";

type Span = TraceDetail["spans"][number];
const at = (ms: number) => new Date(1_800_000_000_000 + ms);

function span(id: string, start: number, end: number | null, rest: Partial<Span> = {}): Span {
  return {
    id,
    traceId: "trace",
    parentId: "root",
    kind: "node",
    name: id,
    status: "success",
    step: 1,
    input: null,
    output: null,
    error: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    startedAt: at(start),
    endedAt: end === null ? null : at(end),
    ...rest,
  };
}

function build(spans: Span[], endedAt: number | null, status: TraceDetail["status"] = "success", loadedAt = 0) {
  return buildTimeline({ status, startedAt: at(0), endedAt: endedAt === null ? null : at(endedAt), loadedAt: at(loadedAt), spans });
}

test("자식 단계를 부모 바로 아래에 펼치고 위치를 계산한다", () => {
  // 시작 순서로는 b가 a의 자식보다 먼저다
  const { rows, totalMs } = build([span("a", 0, 500), span("b", 100, 200), span("a1", 250, 500, { parentId: "a" })], 1000);
  expect(totalMs).toBe(1000);
  expect(rows).toMatchObject([
    { span: { id: "a" }, depth: 0, left: 0, width: 50 },
    { span: { id: "a1" }, depth: 1, left: 25, width: 25 },
    { span: { id: "b" }, depth: 0, left: 10, width: 10 },
  ]);
});

test("사용자를 기다린 시간은 시간축에서 빼고 따로 보여준다", () => {
  const { rows, totalMs } = build(
    [span("ask", 0, 400), span("wait", 400, 500, { status: "waiting" }), span("resume", 60_500, 61_000)],
    61_000,
  );
  expect(totalMs).toBe(1000);
  expect(rows).toMatchObject([
    { span: { id: "ask" }, left: 0, width: 40, isResumed: false },
    { span: { id: "wait" }, left: 40, width: 10, isResumed: false },
    { type: "wait", left: 50, waitedMs: 60_000 },
    { span: { id: "resume" }, left: 50, width: 50, isResumed: true },
  ]);
});

test("아직 답하지 않았으면 마지막 줄에 기다리는 중이라고 표시한다", () => {
  const { rows, totalMs } = build([span("wait", 0, 100, { status: "waiting" })], null, "waiting", 90_000);
  expect(totalMs).toBe(100);
  expect(rows.at(-1)).toMatchObject({ type: "wait", waitedMs: null });
});

test("바깥으로 전달된 에러는 처음 난 단계만 에러 위치로 본다", () => {
  const { rows } = build(
    [span("node", 0, 100, { status: "error" }), span("tool", 10, 90, { parentId: "node", kind: "tool", status: "error" })],
    100,
    "error",
  );
  expect(rows).toMatchObject([{ isErrorOrigin: false }, { isErrorOrigin: true }]);
});

test("실행 중인 단계는 지금까지의 길이로 그린다", () => {
  const { rows } = build([span("a", 0, 500), span("b", 500, null, { status: "running" })], null, "running", 1000);
  expect(rows[1]).toMatchObject({ left: 50, width: 50, durationMs: null });
});

test("단계가 없거나 시간이 0이어도 계산할 수 있다", () => {
  expect(build([], 0).rows).toEqual([]);
  expect(build([span("a", 0, 0)], 0).rows[0]).toMatchObject({ left: 0, width: 0 });
});

test("갈림길이 고른 다음 단계를 읽는다", () => {
  expect(branchTarget({ kind: "branch", output: { output: "reply" } })).toBe("reply");
  expect(branchTarget({ kind: "branch", output: { output: ["a", "__end__"] } })).toBe("a, 끝");
  expect(branchTarget({ kind: "branch", output: null })).toBeNull();
  expect(branchTarget({ kind: "node", output: { output: "reply" } })).toBeNull();
});
