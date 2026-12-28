"use client";

import { CornerDownRight, Hourglass } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { TraceDetail } from "@/server/tracing/queries";
import { formatDuration } from "@/shared/format";
import { stepLabel } from "@/shared/glossary";
import { KIND_LABELS, type RunStatus, STATUS_LABELS } from "@/shared/labels";
import { branchTarget, buildTimeline, type SpanRow, type WaitRow } from "./build-timeline";
import { StepName } from "./names";
import { type PanelTab, SpanPanel } from "./span-panel";

const BAR_COLORS: Record<RunStatus, string> = {
  running: "bg-primary/50 motion-safe:animate-pulse",
  waiting: "bg-waiting-foreground",
  success: "bg-primary",
  error: "bg-destructive",
  canceled: "bg-muted-foreground",
};

// 칸이 좁으면 막대를 이름 아래 줄로 내린다
const ROW = "grid grid-cols-[minmax(0,1fr)_4.5rem] gap-x-4 px-2 @xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_4.5rem]";
const LANE = "relative col-span-2 row-start-2 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1";

export function Timeline({ trace }: { trace: TraceDetail }) {
  const { totalMs, rows } = buildTimeline(trace);
  const spanRows = rows.filter((row) => row.type === "span");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<PanelTab>("summary");

  // 직접 고르기 전에는 실패한 곳을, 없으면 첫 단계를 보여준다. 실행 중에 단계가 늘어나도 따라간다.
  const selected =
    spanRows.find((row) => row.span.id === selectedId) ?? spanRows.find((row) => row.isErrorOrigin) ?? spanRows[0];
  const panel = selected && (
    <SpanPanel row={selected} traceStartedAt={trace.startedAt} tab={tab} onTabChange={setTab} />
  );

  return (
    <div className="mt-3 xl:grid xl:grid-cols-[minmax(0,1fr)_25rem] xl:items-start xl:gap-8">
      <div className="@container">
        <div aria-hidden className={`${ROW} pb-1.5 text-xs text-muted-foreground tabular-nums`}>
          <div className={`${LANE} flex justify-between`}>
            <span>0</span>
            <span>{formatDuration(totalMs / 2)}</span>
            <span>{formatDuration(totalMs)}</span>
          </div>
        </div>
        <ol className="divide-y border-y">
          {rows.map((row) =>
            row.type === "wait" ? (
              <WaitItem key={row.id} row={row} />
            ) : (
              <SpanItem
                key={row.span.id}
                row={row}
                selected={row === selected}
                onSelect={() => setSelectedId(row.span.id)}
                // 좁은 화면에서는 옆에 둘 자리가 없어 고른 단계 바로 아래에 펼친다
                panel={row === selected && <div className="px-2 pb-3 xl:hidden">{panel}</div>}
              />
            ),
          )}
        </ol>
      </div>
      <div className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto [scrollbar-width:thin] xl:block">
        {panel}
      </div>
    </div>
  );
}

type SpanItemProps = { row: SpanRow; selected: boolean; onSelect: () => void; panel: ReactNode };

function SpanItem({ row, selected, onSelect, panel }: SpanItemProps) {
  const { span, depth, left, width, durationMs, isErrorOrigin, isResumed } = row;
  const target = branchTarget(span);
  return (
    <li>
      <div
        className={`${ROW} relative py-2 ${isErrorOrigin ? "bg-destructive/8" : selected ? "bg-muted" : "hover:bg-muted/60"} ${selected ? "shadow-[inset_3px_0_0_var(--primary)]" : ""}`}
      >
        <div className="min-w-0" style={{ paddingLeft: `${depth * 1.25}rem` }}>
          <button
            type="button"
            aria-pressed={selected}
            onClick={onSelect}
            // 이름뿐 아니라 줄 전체를 누를 수 있게 넓힌다
            className="flex cursor-pointer flex-wrap items-baseline gap-x-2 text-left outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {depth > 0 && <CornerDownRight aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground" />}
            <span className={`min-w-0 text-[0.9375rem] wrap-anywhere ${depth === 0 ? "font-medium" : ""}`}>
              {target ? `${stepLabel(target) ?? target}(으)로 이동` : <StepName name={span.name} />}
            </span>
            {(span.kind === "tool" || isResumed) && (
              <span className="shrink-0 text-sm text-muted-foreground">{isResumed ? "재개" : KIND_LABELS[span.kind]}</span>
            )}
            {span.status !== "success" && (
              <span
                className={`shrink-0 text-sm ${span.status === "error" ? "text-destructive" : span.status === "waiting" ? "text-waiting-foreground" : span.status === "canceled" ? "text-muted-foreground" : "text-primary"} ${isErrorOrigin ? "font-medium" : ""}`}
              >
                {isErrorOrigin ? "여기서 실패" : STATUS_LABELS[span.status]}
              </span>
            )}
          </button>
          {isErrorOrigin && span.error && <p className="mt-0.5 text-sm wrap-anywhere text-destructive">{span.error}</p>}
        </div>
        <div aria-hidden className={`${LANE} h-6`}>
          <div
            className={`absolute top-1/2 h-2.5 min-w-0.5 -translate-y-1/2 rounded-xs ${BAR_COLORS[span.status]} ${depth > 0 && span.status === "success" ? "opacity-55" : ""}`}
            // 끝에서 시작한 짧은 막대도 칸 밖으로 나가지 않게 한다
            style={{ left: `min(${left}%, 100% - 2px)`, width: `${width}%` }}
          />
        </div>
        <span className="col-start-2 row-start-1 text-right text-sm leading-6 text-muted-foreground tabular-nums @xl:col-start-3">
          {durationMs === null ? "–" : formatDuration(durationMs)}
        </span>
      </div>
      {panel}
    </li>
  );
}

function WaitItem({ row }: { row: WaitRow }) {
  return (
    <li className={`${ROW} bg-waiting py-2 text-waiting-foreground`}>
      <span className="flex min-w-0 items-center gap-2 text-sm leading-6">
        <Hourglass aria-hidden className="size-4 shrink-0" />
        {row.waitedMs === null ? "사용자의 답을 기다리는 중" : "사용자의 답을 기다림"}
      </span>
      <div aria-hidden className={`${LANE} h-6`}>
        <div className="absolute inset-y-0 border-l-2 border-dashed border-current" style={{ left: `min(${row.left}%, 100% - 2px)` }} />
      </div>
      <span className="col-start-2 row-start-1 text-right text-sm leading-6 font-medium tabular-nums @xl:col-start-3">
        {row.waitedMs === null ? "–" : formatDuration(row.waitedMs)}
      </span>
    </li>
  );
}
