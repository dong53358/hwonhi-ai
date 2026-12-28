import type { RUN_STATUSES, SPAN_KINDS } from "@/server/db/schema";

export type RunStatus = (typeof RUN_STATUSES)[number];
export type SpanKind = (typeof SPAN_KINDS)[number];

export const STATUS_LABELS: Record<RunStatus, string> = {
  running: "실행 중",
  waiting: "승인 대기",
  success: "완료",
  error: "실패",
  canceled: "취소됨",
};

export const KIND_LABELS: Record<SpanKind, string> = {
  node: "처리 단계",
  tool: "도구",
  branch: "갈림길",
};
