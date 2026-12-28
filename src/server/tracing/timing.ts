import type { RunStatus } from "@/shared/labels";

type TimedTrace = { startedAt: Date; endedAt: Date | null };
export type TimedSpan = { status: RunStatus; startedAt: Date; endedAt: Date | null };

/** 사용자의 답을 기다리며 멈춘 구간. 아직 기다리는 중이면 resumedAt이 null이다. */
export type Wait = { stoppedAt: number; resumedAt: number | null };

export function findWaits(traceEndedAt: Date | null, spans: TimedSpan[]): Wait[] {
  return spans.flatMap((span) => {
    if (span.status !== "waiting" || !span.endedAt) return [];
    const stoppedAt = span.endedAt.getTime();
    // 멈춘 뒤 처음 시작한 단계가 재개된 시점이다
    const later = spans.filter((s) => s !== span && s.startedAt.getTime() >= stoppedAt);
    // 재개하지 않고 끝났으면(취소) 끝난 때까지 기다린 것이다
    const resumedAt = later.length ? Math.min(...later.map((s) => s.startedAt.getTime())) : (traceEndedAt?.getTime() ?? null);
    return [{ stoppedAt, resumedAt }];
  });
}

/**
 * 사람을 기다린 시간과 실제로 일한 시간을 나눈다.
 * 끝나지 않은 실행은 아직 알 수 없으므로 workMs가 null이다.
 */
export function measureTrace(trace: TimedTrace, spans: TimedSpan[]) {
  const waitedMs = findWaits(trace.endedAt, spans).reduce((sum, w) => sum + (w.resumedAt === null ? 0 : w.resumedAt - w.stoppedAt), 0);
  const workMs = trace.endedAt ? trace.endedAt.getTime() - trace.startedAt.getTime() - waitedMs : null;
  return { waitedMs, workMs };
}
