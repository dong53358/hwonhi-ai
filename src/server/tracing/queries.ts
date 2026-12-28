import { asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { spans, traces } from "@/server/db/schema";
import { measureTrace } from "./timing";

export const TRACE_LIST_LIMIT = 50;

/** 최근 실행부터 돌려준다 */
export async function listTraces() {
  const rows = await getDb().select().from(traces).orderBy(desc(traces.startedAt)).limit(TRACE_LIST_LIMIT);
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
  const steps = await getDb()
    .select()
    .from(spans)
    .where(eq(spans.traceId, id))
    // runId는 시간순으로 커지므로 같은 밀리초에 시작한 단계도 순서가 맞는다
    .orderBy(asc(spans.startedAt), asc(spans.id));
  return { ...trace, ...measureTrace(trace, steps), failedTools: countFailedTools(steps), spans: steps, loadedAt: new Date() };
}

/** 답변은 정상으로 나갔어도 도구가 실패했을 수 있다 */
function countFailedTools(steps: Pick<typeof spans.$inferSelect, "kind" | "status">[]) {
  return steps.filter((s) => s.kind === "tool" && s.status === "error").length;
}

export type TraceSummary = Awaited<ReturnType<typeof listTraces>>[number];
export type TraceDetail = NonNullable<Awaited<ReturnType<typeof getTrace>>>;
