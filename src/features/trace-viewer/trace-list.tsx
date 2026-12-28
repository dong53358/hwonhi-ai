"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { TracePage, TraceSummary } from "@/server/tracing/queries";
import { formatDateTime, formatDuration } from "@/shared/format";
import { NO_NICKNAME } from "@/shared/labels";
import { isFiltered, toSearch, type TraceFilter } from "@/shared/trace-filter";
import { foldThread, hasFailure } from "./fold-thread";
import { StaleNotice } from "./stale-notice";
import { FailedTools, missingAnswer, Status } from "./status";
import { traceListQuery } from "./trace-queries";

type Props = { initialPage: TracePage; filter: TraceFilter };

export function TraceList({ initialPage, filter }: Props) {
  const { data, isError } = useQuery({ ...traceListQuery(filter), initialData: initialPage });
  const { traces, threadCount, page, pageCount } = data;
  const filtered = isFiltered(filter);
  return (
    <>
      <StaleNotice show={isError} />
      {filtered && traces.length > 0 && (
        <p role="status" className="mb-4 px-2 text-sm text-muted-foreground">
          조건에 맞는 질문이 있는 대화 {threadCount}개. 맞는 질문은 왼쪽에 선을 그었어요.
        </p>
      )}
      {traces.length > 0 ? (
        <div className="flex flex-col gap-6">
          {[...Map.groupBy(traces, (t) => t.threadId)].map(([threadId, own]) => (
            <Thread key={threadId} traces={own} filter={filter} filtered={filtered} />
          ))}
        </div>
      ) : filtered ? (
        <p role="status" className="border-y py-10 text-center">
          조건에 맞는 대화가 없어요.
        </p>
      ) : (
        <p className="border-y py-10 text-center">
          아직 기록이 없어요.{" "}
          <Link href="/chat" className="text-primary underline underline-offset-4">
            채팅에서 질문해 보세요
          </Link>
        </p>
      )}
      {traces.length > 0 && <Pages filter={filter} page={page} pageCount={pageCount} threadCount={threadCount} />}
    </>
  );
}

type ThreadProps = { traces: TraceSummary[]; filter: TraceFilter; filtered: boolean };

/** 대화 하나와 그 안의 질문들. 어디까지가 한 대화인지 보이도록 카드로 묶는다. */
function Thread({ traces, filter, filtered }: ThreadProps) {
  const [expanded, setExpanded] = useState(false);
  const { visible, hiddenCount, hiddenFailures } = foldThread(traces, filtered);
  // 대화 중에 닉네임을 바꿨으면 마지막 것을 쓴다
  const { startedAt: lastAskedAt, nickname, isSample } = traces[traces.length - 1];
  return (
    <section className="overflow-hidden rounded-xl border border-input bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-input bg-secondary px-4 py-2.5">
        <h2 className="flex min-w-0 items-center gap-2 font-semibold">
          <MessagesSquare aria-hidden className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 wrap-anywhere">
            {nickname ?? NO_NICKNAME} · 질문 {traces.length}개
          </span>
          {isSample && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 text-sm font-normal text-primary">공개 샘플</span>}
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          마지막 질문 <time dateTime={lastAskedAt.toISOString()}>{formatDateTime(lastAskedAt)}</time>
        </span>
      </div>
      {hiddenCount > 0 && (
        <Button
          variant="ghost"
          aria-expanded={expanded}
          className="h-10 w-full justify-start rounded-none border-b-border px-4 font-normal focus-visible:ring-inset text-muted-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
          {expanded ? "앞의 질문 접기" : `앞의 질문 ${hiddenCount}개 더 보기`}
          {!expanded && hiddenFailures > 0 && <span className="text-destructive">실패 {hiddenFailures}건</span>}
        </Button>
      )}
      <ul className="divide-y">
        {(expanded ? traces : visible).map((trace) => (
          <TraceRow key={trace.id} trace={trace} filter={filter} highlighted={filtered && trace.matched} />
        ))}
      </ul>
    </section>
  );
}

/** 살펴봐야 할 실행에만 색을 넣는다. 모두 칠하면 정작 봐야 할 것이 묻힌다. */
function rowColor(trace: TraceSummary) {
  if (hasFailure(trace)) return "bg-destructive/5 hover:bg-destructive/10";
  if (trace.status === "waiting") return "bg-waiting/60 hover:bg-waiting";
  return "hover:bg-muted";
}

function TraceRow({ trace, filter, highlighted }: { trace: TraceSummary; filter: TraceFilter; highlighted: boolean }) {
  const list = toSearch(filter);
  return (
    <li>
      <Link
        href={`/admin/traces/${trace.id}${list && `?list=${encodeURIComponent(list)}`}`}
        className={`flex flex-wrap gap-x-4 gap-y-1.5 px-4 py-3.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset md:grid md:grid-cols-[minmax(0,1fr)_8rem_7rem] md:items-center md:gap-x-6 ${rowColor(trace)} ${highlighted ? "shadow-[inset_3px_0_0_var(--primary)]" : ""}`}
      >
        <span className="w-full min-w-0">
          {highlighted && <span className="sr-only">조건에 맞음 </span>}
          <span className="block truncate font-medium">{trace.question}</span>
          <span className="block truncate text-sm text-muted-foreground">{trace.answer ?? missingAnswer(trace.status)}</span>
        </span>
        <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm md:flex-col">
          <Status status={trace.status} />
          <FailedTools count={trace.failedTools} />
        </span>
        <span className="text-sm tabular-nums md:text-right">
          <span className="sr-only">걸린 시간 </span>
          {trace.workMs === null ? "–" : formatDuration(trace.workMs)}
        </span>
      </Link>
    </li>
  );
}

type PagesProps = { filter: TraceFilter } & Pick<TracePage, "page" | "pageCount" | "threadCount">;

/** 한 페이지뿐이어도 보여준다. 숨기면 페이지를 나누는 기능이 없는 것처럼 보인다. */
function Pages({ filter, page, pageCount, threadCount }: PagesProps) {
  const link = (label: string, target: number) =>
    target >= 1 && target <= pageCount ? (
      <Link href={`/admin/traces${toSearch({ ...filter, page: target })}`} className={buttonVariants({ variant: "outline", className: "h-10 px-3" })}>
        {label}
      </Link>
    ) : (
      <span aria-hidden className={buttonVariants({ variant: "outline", className: "h-10 px-3 opacity-50" })}>
        {label}
      </span>
    );
  return (
    <nav aria-label="페이지" className="mt-8 flex items-center justify-center gap-4 text-sm tabular-nums">
      {link("이전", page - 1)}
      <span>
        {page} / {pageCount} <span className="text-muted-foreground">(대화 {threadCount}개)</span>
      </span>
      {link("다음", page + 1)}
    </nav>
  );
}
