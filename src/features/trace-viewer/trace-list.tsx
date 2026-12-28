"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { TraceSummary } from "@/server/tracing/queries";
import { formatDateTime, formatDuration } from "@/shared/format";
import { StaleNotice } from "./stale-notice";
import { FailedTools, Status } from "./status";
import { traceListQuery } from "./trace-queries";

export function TraceList({ initialTraces }: { initialTraces: TraceSummary[] }) {
  const { data: traces, isError } = useQuery({ ...traceListQuery, initialData: initialTraces });
  return (
    <>
      <StaleNotice show={isError} />
      {traces.length === 0 ? (
        <p className="border-y py-10 text-center">
          아직 기록이 없어요.{" "}
          <Link href="/chat" className="text-primary underline underline-offset-4">
            상담에서 질문해 보세요
          </Link>
        </p>
      ) : (
        <TraceRows traces={traces} />
      )}
    </>
  );
}

function TraceRows({ traces }: { traces: TraceSummary[] }) {
  return (
    <ul className="divide-y border-y">
      {traces.map((trace) => (
        <li key={trace.id}>
          <Link
            href={`/admin/traces/${trace.id}`}
            className="flex flex-wrap gap-x-4 gap-y-1.5 px-2 py-3.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:grid md:grid-cols-[minmax(0,1fr)_8rem_7rem_10rem] md:items-center md:gap-x-6"
          >
            <span className="w-full min-w-0">
              <span className="block truncate font-medium">{trace.question}</span>
              <span className="block truncate text-sm text-muted-foreground">{trace.answer ?? (trace.status === "error" ? "답변을 만들지 못했어요" : "아직 답변이 없어요")}</span>
            </span>
            <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm md:flex-col">
              <Status status={trace.status} />
              <FailedTools count={trace.failedTools} />
            </span>
            <span className="text-sm tabular-nums md:text-right">
              <span className="sr-only">걸린 시간 </span>
              {trace.workMs === null ? "–" : formatDuration(trace.workMs)}
            </span>
            <time dateTime={trace.startedAt.toISOString()} className="text-sm text-muted-foreground tabular-nums md:text-right">
              {formatDateTime(trace.startedAt)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
