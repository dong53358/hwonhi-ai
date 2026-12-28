import { expect, test } from "vitest";
import { formatDateTime, formatDuration } from "@/shared/format";
import type { RunStatus } from "@/shared/labels";
import { measureTrace } from "./timing";

const at = (ms: number) => new Date(1_800_000_000_000 + ms);
const span = (status: RunStatus, start: number, end: number | null) => ({
  status,
  startedAt: at(start),
  endedAt: end === null ? null : at(end),
});

test("승인을 기다린 시간은 일한 시간에서 뺀다", () => {
  const spans = [span("success", 0, 400), span("waiting", 400, 410), span("success", 37_410, 37_800)];
  expect(measureTrace({ startedAt: at(0), endedAt: at(37_800) }, spans)).toEqual({ waitedMs: 37_000, workMs: 800 });
});

test("기다린 적이 없으면 전체가 일한 시간이다", () => {
  expect(measureTrace({ startedAt: at(0), endedAt: at(500) }, [span("success", 0, 490)])).toEqual({
    waitedMs: 0,
    workMs: 500,
  });
});

test("아직 승인을 기다리는 실행은 걸린 시간을 정하지 않는다", () => {
  const spans = [span("success", 0, 400), span("waiting", 400, 410)];
  expect(measureTrace({ startedAt: at(0), endedAt: null }, spans)).toEqual({ waitedMs: 0, workMs: null });
});

test.each([
  [0, "0ms"],
  [487, "487ms"],
  [1530, "1.5초"],
  [59_960, "1분"],
  [97_000, "1분 37초"],
  [3_600_000, "1시간"],
  [5_400_000, "1시간 30분"],
])("%d밀리초는 %s로 보여준다", (ms, text) => {
  expect(formatDuration(ms)).toBe(text);
});

test("승인하지 않고 취소하면 취소할 때까지 기다린 것으로 본다", () => {
  const spans = [span("success", 0, 400), span("waiting", 400, 410)];
  expect(measureTrace({ startedAt: at(0), endedAt: at(5_410) }, spans)).toEqual({ waitedMs: 5_000, workMs: 410 });
});

test("시각은 한국 시간으로 보여준다", () => {
  expect(formatDateTime(new Date("2026-12-31T15:00:05Z"))).toBe("1월 1일 00:00:05");
});
