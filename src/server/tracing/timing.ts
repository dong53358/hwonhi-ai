import type { RunStatus } from "@/shared/labels";

type TimedTrace = { startedAt: Date; endedAt: Date | null };
type TimedSpan = { status: RunStatus; startedAt: Date; endedAt: Date | null };

/**
 * 사람을 기다린 시간과 실제로 일한 시간을 나눈다.
 * 끝나지 않은 실행은 아직 알 수 없으므로 workMs가 null이다.
 */
export function measureTrace(trace: TimedTrace, spans: TimedSpan[]) {
  let waitedMs = 0;
  for (const span of spans) {
    if (span.status !== "waiting" || !span.endedAt) continue;
    const stoppedAt = span.endedAt.getTime();
    // 멈춘 뒤 처음 시작한 단계가 재개된 시점이다
    const resumedAt = Math.min(...spans.filter((s) => s !== span).map((s) => s.startedAt.getTime()).filter((t) => t >= stoppedAt));
    if (Number.isFinite(resumedAt)) waitedMs += resumedAt - stoppedAt;
  }
  const workMs = trace.endedAt ? trace.endedAt.getTime() - trace.startedAt.getTime() - waitedMs : null;
  return { waitedMs, workMs };
}
