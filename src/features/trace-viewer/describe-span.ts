import type { TraceDetail } from "@/server/tracing/queries";
import { formatDuration } from "@/shared/format";
import { stepLabel } from "@/shared/glossary";
import { branchTarget, type SpanRow } from "./build-timeline";

type Span = TraceDetail["spans"][number];

export type Change = { key: string; before: unknown; after: unknown };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 노드가 바꾼 공유 메모(State). 노드는 바꿀 값만 내보내므로 이전 값은 입력에서 찾는다.
 * 도구, AI, 갈림길은 상태를 직접 바꾸지 않고, 멈추거나 실패한 노드의 결과는 상태에 반영되지 않는다.
 */
export function findChanges({ kind, status, input, output }: Pick<Span, "kind" | "status" | "input" | "output">): Change[] {
  if (kind !== "node" || status !== "success" || !isRecord(output)) return [];
  const previous = isRecord(input) ? input : {};
  return Object.entries(output)
    .map(([key, after]) => ({ key, before: previous[key] ?? null, after }))
    // 둘 다 jsonb에서 읽어 키 순서가 같으므로 문자열로 비교할 수 있다
    .filter(({ before, after }) => JSON.stringify(before) !== JSON.stringify(after));
}

/** 단계에서 일어난 일을 한 문장으로 설명한다 */
export function describeSpan({ span, durationMs, isErrorOrigin }: SpanRow): string {
  const took = durationMs === null ? "" : `${formatDuration(durationMs)} 만에 `;
  switch (span.status) {
    case "canceled":
      return "사용자가 중단해서 여기서 멈췄어요.";
    case "running":
      return "아직 실행하고 있어요.";
    case "waiting":
      return "사용자에게 되묻고 답을 받으려고 여기서 멈췄어요.";
    case "error":
      return isErrorOrigin ? `${took}실패했어요.` : "안쪽 단계의 실패가 전달되어 함께 실패했어요.";
    case "success": {
      if (span.kind === "tool") return `도구를 호출해 ${took}결과를 받았어요.`;
      if (span.kind === "llm") return `AI가 ${took}답을 만들었어요.`;
      const target = branchTarget(span);
      if (target) return target === "끝" ? "실행을 끝내기로 했어요." : `다음으로 ‘${stepLabel(target) ?? target}’ 단계를 골랐어요.`;
      const changed = findChanges(span).length;
      return changed ? `${took}일을 마치고 공유 메모의 값 ${changed}개를 바꿨어요.` : `${took}일을 마쳤어요. 바꾼 값은 없어요.`;
    }
  }
}
