import { CircleCheck, CircleX, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import { type RunStatus, STATUS_LABELS } from "@/shared/labels";

const STYLES: Record<RunStatus, { icon: typeof CircleCheck; className: string }> = {
  running: { icon: LoaderCircle, className: "text-primary" },
  waiting: { icon: Hourglass, className: "text-waiting-foreground" },
  success: { icon: CircleCheck, className: "text-muted-foreground" },
  error: { icon: CircleX, className: "font-medium text-destructive" },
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
