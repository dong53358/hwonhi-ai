"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import type { TraceDetail as Trace } from "@/server/tracing/queries";
import { formatDateTime, formatDuration, formatTokens } from "@/shared/format";
import { NO_NICKNAME } from "@/shared/labels";
import { GlossaryList } from "./glossary-list";
import { StaleNotice } from "./stale-notice";
import { FailedTools, missingAnswer, Status } from "./status";
import { Timeline } from "./timeline";
import { traceDetailQuery } from "./trace-queries";

type Props = {
  initialTrace: Trace;
  /** 목록의 검색 조건. 다른 질문으로 옮겨 가도 목록으로 돌아갈 때까지 들고 다닌다. */
  linkSuffix: string;
};

export function TraceDetail({ initialTrace, linkSuffix }: Props) {
  const { data: trace, isError } = useQuery({ ...traceDetailQuery(initialTrace.id), initialData: initialTrace });
  return (
    <article>
      <StaleNotice show={isError} />
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{trace.question}</h1>
      <p className="mt-2 max-w-prose leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
        {trace.answer ?? missingAnswer(trace.status)}
      </p>

      <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-y py-4">
        <Fact label="닉네임">
          <span className="wrap-anywhere">{trace.nickname ?? NO_NICKNAME}</span>
        </Fact>
        <Fact label="상태">
          <span className="flex flex-wrap gap-x-3">
            <Status status={trace.status} />
            <FailedTools count={trace.failedTools} />
          </span>
        </Fact>
        <Fact label="걸린 시간">{trace.workMs === null ? "–" : formatDuration(trace.workMs)}</Fact>
        {trace.waitedMs > 0 && <Fact label="사용자를 기다린 시간">{formatDuration(trace.waitedMs)}</Fact>}
        {trace.tokens && (
          <Fact label="토큰 (읽음 / 씀)">
            {formatTokens(trace.tokens.input)} / {formatTokens(trace.tokens.output)}
          </Fact>
        )}
        <Fact label="시작">
          <time dateTime={trace.startedAt.toISOString()}>{formatDateTime(trace.startedAt)}</time>
        </Fact>
      </dl>

      {trace.thread.count > 1 && <ThreadNav thread={trace.thread} linkSuffix={linkSuffix} />}

      <h2 className="mt-8 text-lg font-semibold">거쳐 간 단계</h2>
      {trace.spans.length === 0 ? (
        <p className="mt-2 text-muted-foreground">{trace.status === "running" ? "첫 단계를 기다리고 있어요." : "저장된 단계가 없어요."}</p>
      ) : (
        <Timeline trace={trace} />
      )}
      <GlossaryList />
    </article>
  );
}

function ThreadNav({ thread: { index, count, previous, next }, linkSuffix }: Pick<Trace, "thread"> & Pick<Props, "linkSuffix">) {
  const hrefOf = (id: string) => `/admin/traces/${id}${linkSuffix}`;
  return (
    <nav aria-label="같은 대화의 질문" className="mt-4 text-sm">
      <p className="text-muted-foreground">
        이 대화의 질문 {count}개 중 {index + 1}번째
      </p>
      <ul className="mt-1 flex flex-col items-start">
        {previous && <Neighbor label="이전 질문" href={hrefOf(previous.id)} question={previous.question} />}
        {next && <Neighbor label="다음 질문" href={hrefOf(next.id)} question={next.question} />}
      </ul>
    </nav>
  );
}

function Neighbor({ label, href, question }: { label: string; href: string; question: string }) {
  return (
    <li className="max-w-full">
      <Link href={href} className="flex gap-3 py-1.5 hover:underline">
        <span className="shrink-0 text-muted-foreground">{label}</span>
        <span className="truncate font-medium">{question}</span>
      </Link>
    </li>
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
