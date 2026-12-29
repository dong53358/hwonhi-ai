import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { spans, traces } from "@/server/db/schema";
import { closeBrokenTraces } from "./broken";

export type NewTrace = Pick<typeof traces.$inferInsert, "threadId" | "question" | "nickname"> & { id: string; startedAt: Date };
export type TracePatch = Partial<Pick<typeof traces.$inferSelect, "status" | "answer" | "endedAt">>;
export type NewSpan = typeof spans.$inferInsert;
export type SpanPatch = Partial<Pick<typeof spans.$inferSelect, "status" | "output" | "error" | "inputTokens" | "outputTokens" | "endedAt">>;

export interface TraceStore {
  /** 사용자의 답을 기다리며 멈춘 trace의 ID */
  findWaitingTrace(threadId: string): Promise<string | null>;
  /** 처리하던 서버가 죽어 "실행 중"으로 남은 기록을 실패로 바꾼다 */
  closeBroken(threadId: string): Promise<unknown>;
  /** 시작한 순서대로 돌려준다 */
  listSpans(traceIds: string[]): Promise<NewSpan[]>;
  insertTrace(trace: NewTrace): Promise<unknown>;
  updateTrace(id: string, patch: TracePatch): Promise<unknown>;
  insertSpan(span: NewSpan): Promise<unknown>;
  updateSpan(id: string, patch: SpanPatch): Promise<unknown>;
}

export const dbTraceStore: TraceStore = {
  findWaitingTrace: async (threadId) => {
    const [trace] = await getDb()
      .select({ id: traces.id })
      .from(traces)
      .where(and(eq(traces.threadId, threadId), eq(traces.status, "waiting")))
      .orderBy(desc(traces.startedAt))
      .limit(1);
    return trace?.id ?? null;
  },
  closeBroken: (threadId) => closeBrokenTraces(eq(traces.threadId, threadId)),
  listSpans: (traceIds) =>
    getDb().select().from(spans).where(inArray(spans.traceId, traceIds)).orderBy(asc(spans.startedAt), asc(spans.id)),
  insertTrace: (trace) => getDb().insert(traces).values(trace),
  updateTrace: (id, patch) => getDb().update(traces).set(patch).where(eq(traces.id, id)),
  insertSpan: (span) => getDb().insert(spans).values(span),
  updateSpan: (id, patch) => getDb().update(spans).set(patch).where(eq(spans.id, id)),
};
