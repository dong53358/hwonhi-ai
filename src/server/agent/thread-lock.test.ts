import { setTimeout as wait } from "node:timers/promises";
import { eq, like } from "drizzle-orm";
import { afterAll, expect, test, vi } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { threadRuns } from "@/server/db/schema";
import { ChatConflictError, createDbThreadLock, isLockLost } from "./thread-lock";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

// 메모리를 나눠 쓰지 않는 서버 두 대. 기다리는 시간만 줄였다.
const [serverA, serverB] = [1, 2].map(() => createDbThreadLock({ pollMs: 30, leaseMs: 600 }));
const newThread = () => `test-lock-${crypto.randomUUID()}`;
const rowOf = async (threadId: string) => (await getDb().select().from(threadRuns).where(eq(threadRuns.threadId, threadId)))[0];
const untilAborted = (signal: AbortSignal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));

/** 다른 실행이 잠금을 차지한 것처럼 만든다 */
const steal = (threadId: string, expiresAt: Date) => {
  const row = { runId: crypto.randomUUID(), stopRequested: false, expiresAt };
  return getDb().insert(threadRuns).values({ threadId, ...row }).onConflictDoUpdate({ target: threadRuns.threadId, set: row });
};

afterAll(async () => {
  await getDb().delete(threadRuns).where(like(threadRuns.threadId, "test-lock-%"));
  await getPool().end();
});

test("여러 서버에 동시에 보내도 한 대화방은 하나만 처리하고, 끝나면 다시 받는다", async () => {
  const threadId = newThread();
  const work = vi.fn(() => wait(100, "답"));
  const results = await Promise.allSettled([serverA, serverB, serverA, serverB].map((server) => server.run(threadId, work)));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(ChatConflictError);
  expect(work).toHaveBeenCalledTimes(1);
  expect(await rowOf(threadId)).toBeUndefined();
  expect(await serverB.run(threadId, async () => "다음 답")).toBe("다음 답");
});

test("실패해도 잠금을 푼다", async () => {
  const threadId = newThread();
  await expect(serverA.run(threadId, () => Promise.reject(new Error("실패")))).rejects.toThrow("실패");
  expect(await rowOf(threadId)).toBeUndefined();
});

test("다른 서버가 받은 중단 요청이 처리하는 서버에 전해지고, 다음 질문에는 남지 않는다", async () => {
  const threadId = newThread();
  expect(await serverB.stop(threadId)).toBe(false);
  await serverA.run(threadId, async (signal) => {
    expect(await serverB.stop(threadId)).toBe(true);
    await untilAborted(signal);
    expect(isLockLost(signal)).toBe(false);
  });
  await serverA.run(threadId, async (signal) => {
    await wait(100);
    expect(signal.aborted).toBe(false);
  });
});

test("다른 서버에서도 처리가 끝날 때까지 기다린다", async () => {
  const threadId = newThread();
  await serverB.waitForEnd(threadId);
  let finished = false;
  const running = serverA.run(threadId, async () => {
    await wait(200);
    finished = true;
  });
  await vi.waitUntil(() => rowOf(threadId));
  await serverB.waitForEnd(threadId);
  expect(finished).toBe(true);
  await running;
});

test("만료 시간보다 오래 걸려도 처리하는 동안에는 잠금이 풀리지 않는다", async () => {
  const threadId = newThread();
  await serverA.run(threadId, async (signal) => {
    await wait(1000);
    await expect(serverB.run(threadId, async () => {})).rejects.toThrow(ChatConflictError);
    expect(signal.aborted).toBe(false);
  });
});

test("서버가 죽어 남은 잠금은 만료되면 없는 것으로 본다", async () => {
  const threadId = newThread();
  await steal(threadId, new Date(Date.now() + 60_000));
  await expect(serverA.run(threadId, async () => {})).rejects.toThrow(ChatConflictError);
  await steal(threadId, new Date(Date.now() - 1000));
  expect(await serverA.stop(threadId)).toBe(false);
  await serverA.waitForEnd(threadId);
  expect(await serverA.run(threadId, async () => "답")).toBe("답");
});

test("잠금을 빼앗기면 중단과 구분되게 멈추고, 새 실행의 잠금은 지우지 않는다", async () => {
  const threadId = newThread();
  await serverA.run(threadId, async (signal) => {
    await steal(threadId, new Date(Date.now() + 60_000));
    await untilAborted(signal);
    expect(isLockLost(signal)).toBe(true);
  });
  expect(await rowOf(threadId)).toBeDefined();
});
