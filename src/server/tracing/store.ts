import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { spans, traces } from "@/server/db/schema";

export type NewTrace = Pick<typeof traces.$inferInsert, "threadId" | "question" | "nickname"> & { id: string; startedAt: Date };
export type TracePatch = Partial<Pick<typeof traces.$inferSelect, "status" | "answer" | "endedAt">>;
export type NewSpan = typeof spans.$inferInsert;
export type SpanPatch = Partial<Pick<typeof spans.$inferSelect, "status" | "output" | "error" | "endedAt">>;

export interface TraceStore {
  /** 승인 대기로 멈춘 trace의 ID */
  findWaitingTrace(threadId: string): Promise<string | null>;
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
  insertTrace: (trace) => getDb().insert(traces).values(trace),
  updateTrace: (id, patch) => getDb().update(traces).set(patch).where(eq(traces.id, id)),
  insertSpan: (span) => getDb().insert(spans).values(span),
  updateSpan: (id, patch) => getDb().update(spans).set(patch).where(eq(spans.id, id)),
};
