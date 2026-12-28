import type { ReactNode } from "react";
import type { TraceDetail as Trace } from "@/server/tracing/queries";
import { formatDateTime, formatDuration } from "@/shared/format";
import { KIND_LABELS } from "@/shared/labels";
import { FailedTools, Status } from "./status";

export function TraceDetail({ trace }: { trace: Trace }) {
  return (
    <article>
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{trace.question}</h1>
      <p className="mt-2 max-w-prose leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
        {trace.answer ?? (trace.status === "error" ? "답변을 만들지 못했어요." : "아직 답변이 없어요.")}
      </p>

      <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-y py-4">
        <Fact label="상태">
          <span className="flex flex-wrap gap-x-3">
            <Status status={trace.status} />
            <FailedTools count={trace.failedTools} />
          </span>
        </Fact>
        <Fact label="걸린 시간">{trace.workMs === null ? "–" : formatDuration(trace.workMs)}</Fact>
        {trace.waitedMs > 0 && <Fact label="승인을 기다린 시간">{formatDuration(trace.waitedMs)}</Fact>}
        <Fact label="시작">
          <time dateTime={trace.startedAt.toISOString()}>{formatDateTime(trace.startedAt)}</time>
        </Fact>
      </dl>

      <h2 className="mt-8 text-lg font-semibold">거쳐 간 단계</h2>
      {trace.spans.length === 0 ? (
        <p className="mt-2 text-muted-foreground">저장된 단계가 없어요.</p>
      ) : (
        <ol className="mt-3 divide-y border-y">
          {trace.spans.map((span) => (
            <li
              key={span.id}
              className={`grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-start gap-x-4 px-2 py-2.5 ${span.kind === "node" ? "" : "pl-8"}`}
            >
              <span className="min-w-0">
                <span className={`font-mono text-[0.9375rem] ${span.kind === "node" ? "font-medium" : ""}`}>{span.name}</span>{" "}
                <span className="text-sm whitespace-nowrap text-muted-foreground">{KIND_LABELS[span.kind]}</span>
                {span.error && <span className="mt-0.5 block text-sm wrap-anywhere text-destructive">{span.error}</span>}
              </span>
              <span className="flex h-6 items-center text-sm">
                <Status status={span.status} />
              </span>
              <span className="text-right text-sm leading-6 text-muted-foreground tabular-nums">
                {span.endedAt ? formatDuration(span.endedAt.getTime() - span.startedAt.getTime()) : "–"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 tabular-nums">{children}</dd>
    </div>
  );
}
