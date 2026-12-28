import { Ban, CircleCheck, CircleX, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import { type RunStatus, STATUS_LABELS } from "@/shared/labels";

const STYLES: Record<RunStatus, { icon: typeof CircleCheck; className: string }> = {
  running: { icon: LoaderCircle, className: "text-primary" },
  waiting: { icon: Hourglass, className: "text-waiting-foreground" },
  success: { icon: CircleCheck, className: "text-muted-foreground" },
  error: { icon: CircleX, className: "font-medium text-destructive" },
  canceled: { icon: Ban, className: "text-muted-foreground" },
};

export function Status({ status }: { status: RunStatus }) {
  const { icon: Icon, className } = STYLES[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {STATUS_LABELS[status]}
    </span>
  );
}

/** 완료된 실행 안에 묻힌 도구 실패를 드러낸다 */
export function FailedTools({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-destructive">
      <TriangleAlert aria-hidden className="size-4 shrink-0" />
      도구 실패 {count}건
    </span>
  );
}

/** 답변이 없는 실행에서 답변 자리에 쓰는 문장 */
export function missingAnswer(status: RunStatus): string {
  if (status === "error") return "답변을 만들지 못했어요.";
  if (status === "canceled") return "답변하기 전에 중단하거나 질문을 고쳐서 취소됐어요.";
  return "아직 답변이 없어요.";
}
