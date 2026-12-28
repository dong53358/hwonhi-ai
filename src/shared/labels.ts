import type { RUN_STATUSES, SPAN_KINDS } from "@/server/db/schema";

export type RunStatus = (typeof RUN_STATUSES)[number];
export type SpanKind = (typeof SPAN_KINDS)[number];

/** 닉네임 없이 저장된 기록에 쓰는 이름 */
export const NO_NICKNAME = "이름 없음";

export const STATUS_LABELS: Record<RunStatus, string> = {
  running: "실행 중",
  waiting: "응답 대기",
  success: "완료",
  error: "실패",
  canceled: "취소됨",
};

export const KIND_LABELS: Record<SpanKind, string> = {
  node: "처리 단계",
  tool: "도구",
  branch: "갈림길",
  llm: "AI",
};
