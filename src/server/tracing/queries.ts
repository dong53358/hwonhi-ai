import { asc, desc, eq, getTableColumns, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { spans, traces } from "@/server/db/schema";
import { measureTrace } from "./timing";

export const THREAD_LIST_LIMIT = 20;

/** 최근에 질문한 대화부터, 대화 안에서는 질문한 순서대로 돌려준다. 대화가 중간에 끊기지 않게 대화 수로 자른다. */
export async function listTraces() {
  const lastAskedAt = max(traces.startedAt);
  const recent = getDb()
    .select({ threadId: traces.threadId, lastAskedAt: lastAskedAt.as("last_asked_at") })
    .from(traces)
    .groupBy(traces.threadId)
    .orderBy(desc(lastAskedAt), traces.threadId)
    .limit(THREAD_LIST_LIMIT)
    .as("recent");
  const rows = await getDb()
    .select(getTableColumns(traces))
    .from(traces)
    .innerJoin(recent, eq(traces.threadId, recent.threadId))
    .orderBy(desc(recent.lastAskedAt), traces.threadId, asc(traces.startedAt), asc(traces.id));
  if (rows.length === 0) return [];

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

  return rows.map((trace) => {
    const own = byTrace.get(trace.id) ?? [];
    return { ...trace, ...measureTrace(trace, own), failedTools: countFailedTools(own) };
  });
}

export async function getTrace(id: string) {
  // UUID가 아닌 값으로 조회하면 DB 에러가 난다
  if (!z.uuid().safeParse(id).success) return null;
  const [trace] = await getDb().select().from(traces).where(eq(traces.id, id));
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

export type TraceSummary = Awaited<ReturnType<typeof listTraces>>[number];
export type TraceDetail = NonNullable<Awaited<ReturnType<typeof getTrace>>>;
