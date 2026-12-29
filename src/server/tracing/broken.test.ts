import { eq, inArray } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { spans, threadRuns, threads, traces } from "@/server/db/schema";
import { BROKEN_MESSAGE } from "./broken";
import { getTrace, listTraces } from "./queries";
import { dbTraceStore } from "./store";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const visitorId = crypto.randomUUID();
const OWNER = { visitorId, isAdmin: false };
const threadIds: string[] = [];

/** 답변을 쓰다가 서버가 죽은 것처럼 남은 기록. expiresInMs를 주면 잠금도 남긴다. */
async function leaveRunning(expiresInMs?: number) {
  const threadId = `test-broken-${crypto.randomUUID()}`;
  threadIds.push(threadId);
  const id = crypto.randomUUID();
  // 다른 테스트가 관리자로 읽으며 먼저 정리하지 않게 잠금부터 남긴다
  if (expiresInMs !== undefined) {
    await getDb().insert(threadRuns).values({ threadId, runId: crypto.randomUUID(), expiresAt: new Date(Date.now() + expiresInMs) });
  }
  await getDb().insert(threads).values({ id: threadId, visitorId, title: "질문" });
  await getDb().transaction(async (tx) => {
    await tx.insert(traces).values({ id, threadId, question: "질문" });
    const startedAt = new Date();
    await tx.insert(spans).values([
      { id: crypto.randomUUID(), traceId: id, kind: "node", name: "judge", status: "success", startedAt, endedAt: startedAt },
      { id: crypto.randomUUID(), traceId: id, kind: "node", name: "reply", status: "running", startedAt: new Date(startedAt.getTime() + 1) },
    ]);
  });
  return { id, threadId };
}

const BROKEN_SPANS = [
  { name: "judge", status: "success", error: null },
  { name: "reply", status: "error", error: BROKEN_MESSAGE, endedAt: null },
];

afterAll(async () => {
  await getDb().delete(traces).where(inArray(traces.threadId, threadIds));
  await getDb().delete(threads).where(inArray(threads.id, threadIds));
  await getDb().delete(threadRuns).where(inArray(threadRuns.threadId, threadIds));
  await getPool().end();
});

test("처리하는 서버가 없는 실행은 상세를 열 때 실패로 바뀌고, 걸린 시간은 모르는 것으로 둔다", async () => {
  for (const expiresInMs of [undefined, -1000]) {
    const { id } = await leaveRunning(expiresInMs);
    expect(await getTrace(OWNER, id)).toMatchObject({ status: "error", workMs: null, spans: BROKEN_SPANS });
  }
});

test("처리하고 있는 실행은 건드리지 않는다", async () => {
  const { id } = await leaveRunning(60_000);
  await listTraces(OWNER);
  expect(await getTrace(OWNER, id)).toMatchObject({ status: "running", spans: [{ status: "success" }, { status: "running", error: null }] });
});

test("목록과 대화를 열 때도 정리한다", async () => {
  const listed = await leaveRunning();
  const { traces: found } = await listTraces(OWNER);
  expect(found.find((t) => t.id === listed.id)).toMatchObject({ status: "error" });

  const opened = await leaveRunning();
  await dbTraceStore.closeBroken(opened.threadId);
  expect(await dbTraceStore.listSpans([opened.id])).toMatchObject(BROKEN_SPANS);
  expect(await getDb().select().from(traces).where(eq(traces.id, opened.id))).toMatchObject([{ status: "error", endedAt: null }]);
});
