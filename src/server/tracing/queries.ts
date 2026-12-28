import { and, asc, countDistinct, desc, eq, exists, getTableColumns, gte, ilike, inArray, lt, max, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { spans, threads, traces } from "@/server/db/schema";
import type { Viewer } from "@/server/viewer";
import { NO_FILTER, parseKoreanTime, type TraceFilter } from "@/shared/trace-filter";
import { measureTrace } from "./timing";

export const THREADS_PER_PAGE = 20;

/** 이 사람이 볼 수 있는 기록인지 검사하는 식. 자기 대화와 공개 샘플만 보이고, 관리자에게는 모두 보인다. */
function visibleTo({ visitorId, isAdmin }: Viewer) {
  if (isAdmin) return undefined;
  const visible = getDb()
    .select({ id: threads.id })
    .from(threads)
    .where(or(eq(threads.visitorId, visitorId), eq(threads.isSample, true)));
  return inArray(traces.threadId, visible);
}

/** 질문 하나가 조건에 맞는지 검사하는 식. 조건이 없으면 모두 맞는다. */
function matches({ q, status, from, to }: TraceFilter) {
  // %와 _를 글자 그대로 찾는다
  const text = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const failedTool = getDb()
    .select({ one: sql`1` })
    .from(spans)
    .where(and(eq(spans.traceId, traces.id), eq(spans.kind, "tool"), eq(spans.status, "error")));
  return (
    and(
      q ? or(ilike(traces.question, text), ilike(traces.answer, text), ilike(traces.nickname, text)) : undefined,
      // 답변은 나갔어도 도구가 실패했으면 실패로 찾는다
      status === "error" ? or(eq(traces.status, "error"), exists(failedTool)) : status ? eq(traces.status, status) : undefined,
      from ? gte(traces.startedAt, parseKoreanTime(from)) : undefined,
      // 고른 1분의 끝까지 포함한다
      to ? lt(traces.startedAt, new Date(parseKoreanTime(to).getTime() + 60_000)) : undefined,
    ) ?? sql`true`
  );
}

/**
 * 최근에 질문한 대화부터, 대화 안에서는 질문한 순서대로 돌려준다.
 * 맥락을 볼 수 있게, 조건에 맞는 질문이 하나라도 있으면 그 대화를 통째로 돌려준다.
 */
export async function listTraces(viewer: Viewer, filter: TraceFilter = NO_FILTER) {
  const visible = visibleTo(viewer);
  const condition = matches(filter);
  const [{ threadCount }] = await getDb()
    .select({ threadCount: countDistinct(traces.threadId) })
    .from(traces)
    .where(and(visible, condition));
  const pageCount = Math.max(1, Math.ceil(threadCount / THREADS_PER_PAGE));
  // 기록이 줄어 없어진 페이지를 열면 마지막 페이지를 보여준다
  const page = Math.min(filter.page, pageCount);
  const lastAskedAt = max(traces.startedAt);
  const recent = getDb()
    .select({ threadId: traces.threadId, lastAskedAt: lastAskedAt.as("last_asked_at") })
    .from(traces)
    .where(visible)
    .groupBy(traces.threadId)
    .having(sql`bool_or(${condition})`)
    .orderBy(desc(lastAskedAt), traces.threadId)
    .limit(THREADS_PER_PAGE)
    .offset((page - 1) * THREADS_PER_PAGE)
    .as("recent");
  // 답변이나 닉네임이 null이면 조건도 null이 될 수 있다
  const rows = await getDb()
    .select({ ...getTableColumns(traces), matched: sql<boolean>`coalesce(${condition}, false)`, isSample: threads.isSample })
    .from(traces)
    .innerJoin(recent, eq(traces.threadId, recent.threadId))
    .leftJoin(threads, eq(traces.threadId, threads.id))
    .orderBy(desc(recent.lastAskedAt), traces.threadId, asc(traces.startedAt), asc(traces.id));
  if (rows.length === 0) return { traces: [], threadCount, page, pageCount };

  // 입력과 출력은 크므로 목록에서는 읽지 않는다
  const steps = await getDb()
    .select({
      traceId: spans.traceId,
      kind: spans.kind,
      status: spans.status,
      startedAt: spans.startedAt,
      endedAt: spans.endedAt,
    })
    .from(spans)
    .where(inArray(spans.traceId, rows.map((t) => t.id)));
  const byTrace = Map.groupBy(steps, (s) => s.traceId);

  const list = rows.map((trace) => {
    const own = byTrace.get(trace.id) ?? [];
    return { ...trace, isSample: trace.isSample ?? false, ...measureTrace(trace, own), failedTools: countFailedTools(own) };
  });
  return { traces: list, threadCount, page, pageCount };
}

/** 없는 기록과 볼 수 없는 기록은 똑같이 null이다 */
export async function getTrace(viewer: Viewer, id: string) {
  // UUID가 아닌 값으로 조회하면 DB 에러가 난다
  if (!z.uuid().safeParse(id).success) return null;
  const [trace] = await getDb().select().from(traces).where(and(eq(traces.id, id), visibleTo(viewer)));
  if (!trace) return null;
  const [steps, questions] = await Promise.all([
    getDb()
      .select()
      .from(spans)
      .where(eq(spans.traceId, id))
      // runId는 시간순으로 커지므로 같은 밀리초에 시작한 단계도 순서가 맞는다
      .orderBy(asc(spans.startedAt), asc(spans.id)),
    getDb()
      .select({ id: traces.id, question: traces.question })
      .from(traces)
      .where(eq(traces.threadId, trace.threadId))
      .orderBy(asc(traces.startedAt), asc(traces.id)),
  ]);
  const index = questions.findIndex((q) => q.id === id);
  const questionAt = (i: number): (typeof questions)[number] | null => questions[i] ?? null;
  return {
    ...trace,
    ...measureTrace(trace, steps),
    failedTools: countFailedTools(steps),
    tokens: sumTokens(steps),
    spans: steps,
    /** 같은 대화에서 이 질문의 앞뒤 질문 */
    thread: { index, count: questions.length, previous: questionAt(index - 1), next: questionAt(index + 1) },
    loadedAt: new Date(),
  };
}

/** 답변은 정상으로 나갔어도 도구가 실패했을 수 있다 */
function countFailedTools(steps: Pick<typeof spans.$inferSelect, "kind" | "status">[]) {
  return steps.filter((s) => s.kind === "tool" && s.status === "error").length;
}

/** AI를 부르지 않았거나 토큰 수를 받지 못했으면 null */
function sumTokens(steps: Pick<typeof spans.$inferSelect, "inputTokens" | "outputTokens">[]) {
  const counted = steps.filter((s) => s.inputTokens !== null || s.outputTokens !== null);
  if (counted.length === 0) return null;
  const sum = (key: "inputTokens" | "outputTokens") => counted.reduce((total, s) => total + (s[key] ?? 0), 0);
  return { input: sum("inputTokens"), output: sum("outputTokens") };
}

export type TracePage = Awaited<ReturnType<typeof listTraces>>;
export type TraceSummary = TracePage["traces"][number];
export type TraceDetail = NonNullable<Awaited<ReturnType<typeof getTrace>>>;
