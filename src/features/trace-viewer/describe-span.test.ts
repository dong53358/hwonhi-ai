import { expect, test } from "vitest";
import type { SpanRow } from "./build-timeline";
import { describeSpan, findChanges } from "./describe-span";

const node = { kind: "node", status: "success" } as const;

test("이전과 달라진 값만 바뀐 값으로 본다", () => {
  const input = { question: "환불", intent: null, order: { id: "1002" }, refundBlockedReason: null };
  const output = { intent: "refund", orderId: "1002", order: { id: "1002" }, refundBlockedReason: null };
  expect(findChanges({ ...node, input, output })).toEqual([
    { key: "intent", before: null, after: "refund" },
    // 입력에 없던 값은 이전 값을 null로 본다
    { key: "orderId", before: null, after: "1002" },
  ]);
});

test("값이 지워진 것도 바뀐 값이다", () => {
  expect(findChanges({ ...node, input: { order: { id: "1" } }, output: { order: null } })).toEqual([
    { key: "order", before: { id: "1" }, after: null },
  ]);
});

test.each([
  ["도구", { kind: "tool", status: "success" }],
  ["갈림길", { kind: "branch", status: "success" }],
  ["승인 대기로 멈춘 노드", { kind: "node", status: "waiting" }],
  ["실패한 노드", { kind: "node", status: "error" }],
] as const)("%s의 출력은 상태 변경이 아니다", (_, span) => {
  expect(findChanges({ ...span, input: {}, output: { orderId: "1002" } })).toEqual([]);
});

function describe(span: Partial<SpanRow["span"]>, row: Partial<SpanRow> = {}) {
  return describeSpan({ span: { input: {}, output: null, ...span }, durationMs: 405, isErrorOrigin: false, ...row } as SpanRow);
}

test("단계마다 일어난 일을 한 문장으로 설명한다", () => {
  expect(describe({ ...node, output: { intent: "refund" } })).toBe("405ms 만에 일을 마치고 공유 상태의 값 1개를 바꿨어요.");
  expect(describe({ kind: "tool", status: "success" })).toBe("도구를 호출해 405ms 만에 결과를 받았어요.");
  expect(describe({ kind: "branch", status: "success", output: { output: "reply" } })).toBe("다음으로 ‘reply’ 단계를 골랐어요.");
  expect(describe({ kind: "node", status: "waiting" })).toContain("승인을 받으려고");
  expect(describe({ kind: "tool", status: "error" }, { isErrorOrigin: true })).toBe("405ms 만에 실패했어요.");
  expect(describe({ kind: "node", status: "error" })).toContain("안쪽 단계의 실패");
  expect(describe({ kind: "node", status: "running" }, { durationMs: null })).toBe("아직 실행하고 있어요.");
});
