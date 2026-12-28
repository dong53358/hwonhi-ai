import type { TraceDetail } from "@/server/tracing/queries";
import { findWaits } from "@/server/tracing/timing";

type Span = TraceDetail["spans"][number];
type Input = Pick<TraceDetail, "status" | "startedAt" | "endedAt" | "loadedAt" | "spans">;

export type SpanRow = {
  type: "span";
  span: Span;
  depth: number;
  /** 시간축에서의 위치와 길이(%) */
  left: number;
  width: number;
  durationMs: number | null;
  /** 에러가 처음 난 단계. 이 에러를 넘겨받아 함께 실패한 바깥 단계는 false */
  isErrorOrigin: boolean;
  /** 사용자의 답을 기다린 뒤 다시 실행된 단계 */
  isResumed: boolean;
};

/** waitedMs가 null이면 아직 기다리는 중이다 */
export type WaitRow = { type: "wait"; id: string; left: number; waitedMs: number | null };

/**
 * 단계를 트리 순서로 펼치고 시간축 위치를 계산한다.
 * 사용자를 기다린 시간은 실제 작업보다 훨씬 길어서 시간축에서 빼고 별도 줄로 보여준다.
 */
export function buildTimeline({ status, startedAt, endedAt, loadedAt, spans }: Input) {
  const waits = findWaits(endedAt, spans);
  const start = startedAt.getTime();
  const toWorkMs = (time: number) =>
    waits.reduce((ms, { stoppedAt, resumedAt }) => {
      const until = resumedAt === null ? time : Math.min(time, resumedAt);
      return ms - Math.max(0, until - stoppedAt);
    }, time - start);

  const lastSpanEnd = Math.max(start, ...spans.map((s) => (s.endedAt ?? s.startedAt).getTime()));
  const end = endedAt?.getTime() ?? (status === "running" ? loadedAt.getTime() : lastSpanEnd);
  const totalMs = Math.max(1, toWorkMs(end));
  const percent = (ms: number) => Math.min(100, Math.max(0, (ms / totalMs) * 100));

  const ids = new Set(spans.map((s) => s.id));
  // 최상위 실행은 저장하지 않으므로, 부모를 찾을 수 없으면 맨 바깥 단계다
  const byParent = Map.groupBy(spans, (s) => (s.parentId && ids.has(s.parentId) ? s.parentId : null));
  const childrenOf = (id: string | null) => byParent.get(id) ?? [];

  const rows: (SpanRow | WaitRow)[] = [];
  const pending = [...waits];

  function visit(span: Span, depth: number) {
    const from = span.startedAt.getTime();
    const wait = depth === 0 && pending[0]?.resumedAt != null && from >= pending[0].resumedAt ? pending.shift() : undefined;
    if (wait) rows.push(toWaitRow(wait));

    const left = percent(toWorkMs(from));
    rows.push({
      type: "span",
      span,
      depth,
      left,
      width: percent(toWorkMs(span.endedAt?.getTime() ?? end)) - left,
      durationMs: span.endedAt ? span.endedAt.getTime() - from : null,
      isErrorOrigin: span.status === "error" && !childrenOf(span.id).some((c) => c.status === "error"),
      isResumed: wait !== undefined,
    });
    for (const child of childrenOf(span.id)) visit(child, depth + 1);
  }

  function toWaitRow({ stoppedAt, resumedAt }: (typeof waits)[number]): WaitRow {
    return {
      type: "wait",
      id: `wait-${stoppedAt}`,
      left: percent(toWorkMs(stoppedAt)),
      waitedMs: resumedAt === null ? null : resumedAt - stoppedAt,
    };
  }

  for (const span of childrenOf(null)) visit(span, 0);
  rows.push(...pending.map(toWaitRow));
  return { totalMs, rows };
}

/** 갈림길이 고른 다음 단계의 이름 */
export function branchTarget({ kind, output }: Pick<Span, "kind" | "output">): string | null {
  if (kind !== "branch" || typeof output !== "object" || output === null || !("output" in output)) return null;
  const targets = [output.output].flat().filter((t) => typeof t === "string");
  return targets.length ? targets.map((t) => (t === "__end__" ? "끝" : t)).join(", ") : null;
}
