import { CornerDownRight, Hourglass } from "lucide-react";
import type { TraceDetail } from "@/server/tracing/queries";
import { formatDuration } from "@/shared/format";
import { KIND_LABELS, type RunStatus, STATUS_LABELS } from "@/shared/labels";
import { branchTarget, buildTimeline, type SpanRow, type WaitRow } from "./build-timeline";

const BAR_COLORS: Record<RunStatus, string> = {
  running: "bg-primary/50 motion-safe:animate-pulse",
  waiting: "bg-waiting-foreground",
  success: "bg-primary",
  error: "bg-destructive",
};

// 좁은 화면에서는 막대를 이름 아래 줄로 내린다
const ROW = "grid grid-cols-[minmax(0,1fr)_4.5rem] gap-x-4 px-2 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_4.5rem]";
const LANE = "relative col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1";

export function Timeline({ trace }: { trace: TraceDetail }) {
  const { totalMs, rows } = buildTimeline(trace);
  return (
    <div className="mt-3">
      <div aria-hidden className={`${ROW} pb-1.5 text-xs text-muted-foreground tabular-nums`}>
        <div className={`${LANE} flex justify-between`}>
          <span>0</span>
          <span>{formatDuration(totalMs / 2)}</span>
          <span>{formatDuration(totalMs)}</span>
        </div>
      </div>
      <ol className="divide-y border-y">
        {rows.map((row) =>
          row.type === "wait" ? <WaitItem key={row.id} row={row} /> : <SpanItem key={row.span.id} row={row} />,
        )}
      </ol>
    </div>
  );
}

function SpanItem({ row }: { row: SpanRow }) {
  const { span, depth, left, width, durationMs, isErrorOrigin, isResumed } = row;
  const target = branchTarget(span);
  return (
    <li className={`${ROW} py-2 ${isErrorOrigin ? "bg-destructive/8" : ""}`}>
      <div className="min-w-0" style={{ paddingLeft: `${depth * 1.25}rem` }}>
        <span className="flex flex-wrap items-baseline gap-x-2">
          {depth > 0 && <CornerDownRight aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground" />}
          <span className={`min-w-0 text-[0.9375rem] wrap-anywhere ${depth === 0 ? "font-medium" : ""}`}>
            {target ? (
              <>
                <span className="sr-only">다음: </span>
                <span className="font-mono">{target}</span>
              </>
            ) : (
              <span className="font-mono">{span.name}</span>
            )}
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">
            {target ? "(으)로 이동" : KIND_LABELS[span.kind]}
            {isResumed && " · 재개"}
          </span>
          {span.status !== "success" && (
            <span
              className={`shrink-0 text-sm ${span.status === "error" ? "text-destructive" : span.status === "waiting" ? "text-waiting-foreground" : "text-primary"} ${isErrorOrigin ? "font-medium" : ""}`}
            >
              {isErrorOrigin ? "여기서 실패" : STATUS_LABELS[span.status]}
            </span>
          )}
        </span>
        {isErrorOrigin && span.error && <p className="mt-0.5 text-sm wrap-anywhere text-destructive">{span.error}</p>}
      </div>
      <div aria-hidden className={`${LANE} h-6`}>
        <div
          className={`absolute top-1/2 h-2.5 min-w-0.5 -translate-y-1/2 rounded-xs ${BAR_COLORS[span.status]} ${depth > 0 && span.status === "success" ? "opacity-55" : ""}`}
          // 끝에서 시작한 짧은 막대도 칸 밖으로 나가지 않게 한다
          style={{ left: `min(${left}%, 100% - 2px)`, width: `${width}%` }}
        />
      </div>
      <span className="col-start-2 row-start-1 text-right text-sm leading-6 text-muted-foreground tabular-nums md:col-start-3">
        {durationMs === null ? "–" : formatDuration(durationMs)}
      </span>
    </li>
  );
}

function WaitItem({ row }: { row: WaitRow }) {
  return (
    <li className={`${ROW} bg-waiting py-2 text-waiting-foreground`}>
      <span className="flex min-w-0 items-center gap-2 text-sm leading-6">
        <Hourglass aria-hidden className="size-4 shrink-0" />
        {row.waitedMs === null ? "사람의 승인을 기다리는 중" : "사람의 승인을 기다림"}
      </span>
      <div aria-hidden className={`${LANE} h-6`}>
        <div className="absolute inset-y-0 border-l-2 border-dashed border-current" style={{ left: `min(${row.left}%, 100% - 2px)` }} />
      </div>
      <span className="col-start-2 row-start-1 text-right text-sm leading-6 font-medium tabular-nums md:col-start-3">
        {row.waitedMs === null ? "–" : formatDuration(row.waitedMs)}
      </span>
    </li>
  );
}
