import { expect, test } from "vitest";
import type { TraceSummary } from "@/server/tracing/queries";
import { foldThread } from "./fold-thread";

const thread = (...overrides: Partial<TraceSummary>[]) =>
  overrides.map((o, i) => ({ id: String(i), status: "success", failedTools: 0, matched: true, ...o }) as TraceSummary);
const ids = (traces: TraceSummary[]) => traces.map((t) => t.id);

test("질문이 3개까지면 접지 않는다", () => {
  expect(foldThread(thread({}, {}, {}), false)).toMatchObject({ hiddenCount: 0, hiddenFailures: 0 });
});

test("4개부터 최근 3개만 보여주고, 접힌 실패를 센다", () => {
  const { visible, ...hidden } = foldThread(thread({ status: "error" }, { failedTools: 1 }, {}, { status: "error" }, {}, {}), false);
  expect(ids(visible)).toEqual(["3", "4", "5"]);
  expect(hidden).toEqual({ hiddenCount: 3, hiddenFailures: 2 });
});

test("검색하면 조건에 맞는 질문은 접지 않는다", () => {
  const { visible, hiddenCount } = foldThread(
    thread({ matched: false }, { matched: true }, { matched: false }, { matched: false }, { matched: false }),
    true,
  );
  expect(ids(visible)).toEqual(["1", "2", "3", "4"]);
  expect(hiddenCount).toBe(1);
});
