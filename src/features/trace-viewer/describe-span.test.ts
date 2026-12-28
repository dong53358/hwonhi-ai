import { expect, test } from "vitest";
import type { SpanRow } from "./build-timeline";
import { describeSpan, findChanges } from "./describe-span";

const node = { kind: "node", status: "success" } as const;

test("이전과 달라진 값만 바뀐 값으로 본다", () => {
  const input = { question: "질문", action: null, clarification: { prompt: "언제?" }, searchFailed: null };
  const output = { action: "search", searchQuery: "검색어", clarification: { prompt: "언제?" }, searchFailed: null };
  expect(findChanges({ ...node, input, output })).toEqual([
    { key: "action", before: null, after: "search" },
    // 입력에 없던 값은 이전 값을 null로 본다
    { key: "searchQuery", before: null, after: "검색어" },
  ]);
});

test("값이 지워진 것도 바뀐 값이다", () => {
  expect(findChanges({ ...node, input: { clarification: { prompt: "언제?" } }, output: { clarification: null } })).toEqual([
    { key: "clarification", before: { prompt: "언제?" }, after: null },
  ]);
});

test.each([
  ["도구", { kind: "tool", status: "success" }],
  ["AI", { kind: "llm", status: "success" }],
  ["갈림길", { kind: "branch", status: "success" }],
  ["답을 기다리며 멈춘 노드", { kind: "node", status: "waiting" }],
  ["실패한 노드", { kind: "node", status: "error" }],
] as const)("%s의 출력은 상태 변경이 아니다", (_, span) => {
  expect(findChanges({ ...span, input: {}, output: { action: "search" } })).toEqual([]);
});

function describe(span: Partial<SpanRow["span"]>, row: Partial<SpanRow> = {}) {
  return describeSpan({ span: { input: {}, output: null, ...span }, durationMs: 405, isErrorOrigin: false, ...row } as SpanRow);
}

test("단계마다 일어난 일을 한 문장으로 설명한다", () => {
  expect(describe({ ...node, output: { action: "search" } })).toBe("405ms 만에 일을 마치고 공유 메모의 값 1개를 바꿨어요.");
  expect(describe({ kind: "tool", status: "success" })).toBe("도구를 호출해 405ms 만에 결과를 받았어요.");
  expect(describe({ kind: "llm", status: "success" })).toBe("AI가 405ms 만에 답을 만들었어요.");
  expect(describe({ kind: "branch", status: "success", output: { output: "reply" } })).toBe("다음으로 ‘답변 작성’ 단계를 골랐어요.");
  expect(describe({ kind: "node", status: "waiting" })).toContain("답을 받으려고");
  expect(describe({ kind: "tool", status: "error" }, { isErrorOrigin: true })).toBe("405ms 만에 실패했어요.");
  expect(describe({ kind: "node", status: "error" })).toContain("안쪽 단계의 실패");
  expect(describe({ kind: "node", status: "running" }, { durationMs: null })).toBe("아직 실행하고 있어요.");
});
