import { expect, test } from "vitest";
import type { TraceDetail, TraceSummary } from "@/server/tracing/queries";
import { detailInterval, listInterval, parseDetail, parseList } from "./trace-queries";

const trace: TraceSummary = {
  id: "t",
  threadId: "thread",
  question: "질문",
  answer: null,
  status: "running",
  startedAt: new Date("2026-12-28T07:00:00.123Z"),
  endedAt: null,
  waitedMs: 0,
  workMs: null,
  failedTools: 0,
};

const viaJson = (value: unknown) => JSON.parse(JSON.stringify(value));

test("API로 받은 기록은 서버에서 바로 읽은 것과 같다", () => {
  expect(parseList(viaJson([trace]))).toEqual([trace]);

  const detail: TraceDetail = {
    ...trace,
    loadedAt: new Date("2026-12-28T07:00:02Z"),
    thread: { index: 1, count: 2, previous: { id: "p", question: "앞 질문" }, next: null },
    spans: [
      {
        id: "s",
        traceId: "t",
        parentId: null,
        kind: "node",
        name: "classify",
        status: "success",
        step: 1,
        // 값 안의 날짜 모양 문자열은 건드리지 않는다
        input: { startedAt: "2026-12-28T07:00:00Z" },
        output: null,
        error: null,
        startedAt: new Date("2026-12-28T07:00:00.200Z"),
        endedAt: new Date("2026-12-28T07:00:00.300Z"),
      },
    ],
  };
  expect(parseDetail(viaJson(detail))).toEqual(detail);
});

test("끝난 실행은 다시 조회하지 않고, 실행 중이면 1초마다 조회한다", () => {
  expect(detailInterval("success")).toBe(false);
  expect(detailInterval("error")).toBe(false);
  expect(detailInterval("running")).toBe(1000);
  expect(listInterval(["success", "running"])).toBe(1000);
  expect(listInterval(["success", "waiting"])).toBe(5000);
});
