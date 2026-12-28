import type { TraceSummary } from "@/server/tracing/queries";

/** 접었을 때 보여줄 최근 질문 수 */
const RECENT = 3;

/** 완료됐더라도 도구가 실패했으면 살펴볼 실행으로 본다 */
export const hasFailure = ({ status, failedTools }: Pick<TraceSummary, "status" | "failedTools">) =>
  status === "error" || failedTools > 0;

/** 긴 대화에서 접어 둘 앞쪽 질문을 고른다. 검색했을 때는 조건에 맞는 질문을 접지 않는다. */
export function foldThread(traces: TraceSummary[], filtered: boolean) {
  const isHidden = (trace: TraceSummary, index: number) => index < traces.length - RECENT && !(filtered && trace.matched);
  const hidden = traces.filter(isHidden);
  return {
    visible: traces.filter((trace, index) => !isHidden(trace, index)),
    hiddenCount: hidden.length,
    hiddenFailures: hidden.filter(hasFailure).length,
  };
}
