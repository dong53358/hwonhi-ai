import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { threadRuns } from "@/server/db/schema";

/** 지금 대화 상태에서는 받을 수 없는 요청. 메시지를 화면에 그대로 보여준다. */
export class ChatConflictError extends Error {
  name = "ChatConflictError";
}

/** 잠금을 잃어 다른 실행이 대화를 이어 갈 수 있다. 사용자의 중단과 달리 대화에 아무것도 저장하면 안 된다. */
export class LockLostError extends Error {
  name = "LockLostError";
  message = "대화방 잠금을 잃어 실행을 멈췄습니다.";
}

export const isLockLost = (signal?: AbortSignal) => signal?.reason instanceof LockLostError;

/** 한 대화방의 요청을 한 번에 하나만 처리한다 */
export interface ThreadLock {
  /** 이미 처리 중이면 ChatConflictError를 던진다. signal은 사용자가 중단하거나 잠금을 잃으면 켜진다. */
  run<T>(threadId: string, work: (signal: AbortSignal) => Promise<T>): Promise<T>;
  /** 처리 중인 요청에 중단을 알린다. 처리 중인 것이 없으면 false */
  stop(threadId: string): Promise<boolean>;
  /** 처리 중인 요청이 있으면 끝날 때까지 기다린다 */
  waitForEnd(threadId: string): Promise<void>;
}

export const newConflict = () => new ChatConflictError("앞의 요청을 처리하고 있어요. 잠시만 기다려 주세요.");

/**
 * 요청마다 다른 서버가 받을 수 있어 메모리가 아니라 DB에 둔다.
 * 처리하는 서버가 pollMs마다 만료를 미루고, 서버가 죽으면 leaseMs 뒤에 저절로 풀린다.
 */
export function createDbThreadLock({ pollMs = 1000, leaseMs = 15_000 } = {}): ThreadLock {
  // 서버마다 시계가 다를 수 있어 시각은 모두 DB의 것을 쓴다
  const now = sql`now()`;
  const nextExpiry = sql`now() + ${leaseMs} * interval '1 millisecond'`;
  const own = (threadId: string, runId: string) => and(eq(threadRuns.threadId, threadId), eq(threadRuns.runId, runId));
  const alive = (threadId: string) => and(eq(threadRuns.threadId, threadId), gt(threadRuns.expiresAt, now));

  /** 줄이 없거나 만료됐을 때만 차지한다 */
  async function acquire(threadId: string, runId: string) {
    const taken = await getDb()
      .insert(threadRuns)
      .values({ threadId, runId, expiresAt: nextExpiry })
      .onConflictDoUpdate({
        target: threadRuns.threadId,
        set: { runId, stopRequested: false, expiresAt: nextExpiry },
        setWhere: lte(threadRuns.expiresAt, now),
      })
      .returning({ runId: threadRuns.runId });
    return taken.length > 0;
  }

  /** 만료를 미루면서 중단 요청이 왔는지도 함께 읽는다 */
  async function keepAlive(threadId: string, runId: string, controller: AbortController, finished: AbortSignal) {
    let renewedAt = Date.now();
    while (true) {
      await wait(pollMs, undefined, { signal: finished }).catch(() => {});
      if (finished.aborted) return;
      const askedAt = Date.now();
      try {
        const [row] = await getDb()
          .update(threadRuns)
          .set({ expiresAt: nextExpiry })
          .where(own(threadId, runId))
          .returning({ stopRequested: threadRuns.stopRequested });
        if (!row) return controller.abort(new LockLostError());
        renewedAt = askedAt;
        // 중단한 뒤에도 쓰던 글을 저장할 때까지 잠금이 필요해 계속 미룬다
        if (row.stopRequested) controller.abort();
      } catch (error) {
        // 한 번 실패했다고 답변을 버리지 않는다. 만료될 만큼 이어지면 다른 실행이 시작됐을 수 있다.
        console.error("대화방 잠금을 연장하지 못했습니다.", error);
        if (Date.now() - renewedAt >= leaseMs) return controller.abort(new LockLostError());
      }
    }
  }

  return {
    async run(threadId, work) {
      const runId = randomUUID();
      if (!(await acquire(threadId, runId))) throw newConflict();
      const controller = new AbortController();
      const finished = new AbortController();
      void keepAlive(threadId, runId, controller, finished.signal);
      try {
        return await work(controller.signal);
      } finally {
        finished.abort();
        // 지우지 못해도 곧 만료되므로 이미 만든 답변은 내보낸다
        await getDb()
          .delete(threadRuns)
          .where(own(threadId, runId))
          .catch((error) => console.error("대화방 잠금을 풀지 못했습니다.", error));
      }
    },

    async stop(threadId) {
      const stopped = await getDb()
        .update(threadRuns)
        .set({ stopRequested: true })
        .where(alive(threadId))
        .returning({ runId: threadRuns.runId });
      return stopped.length > 0;
    },

    async waitForEnd(threadId) {
      while ((await getDb().select({ runId: threadRuns.runId }).from(threadRuns).where(alive(threadId))).length > 0) {
        await wait(pollMs);
      }
    },
  };
}
