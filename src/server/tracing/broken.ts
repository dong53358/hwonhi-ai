import { and, eq, gt, inArray, notExists, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { spans, threadRuns, traces } from "@/server/db/schema";

/** 답변은 나갔는데 기록만 저장하지 못했을 수도 있어 서버가 멈췄다고 단정하지 않는다 */
export const BROKEN_MESSAGE = "서버가 멈췄거나 기록을 저장하지 못해 여기서 끊겼어요.";

/**
 * "실행 중"인데 처리하는 서버가 없는 기록을 실패로 바꾼다. 죽은 서버는 끝났다고 남기지 못하므로 읽는 쪽이 정리한다.
 * 실행은 기록을 모두 저장한 뒤에 잠금을 풀기 때문에, 잠금이 없으면 더 저장될 것이 없다.
 * 끝난 시각은 알 수 없으므로 비워 둔다. 정리하지 못해도 기록은 보여준다.
 */
export async function closeBrokenTraces(scope: SQL | undefined) {
  const db = getDb();
  const alive = db
    .select({ one: sql`1` })
    .from(threadRuns)
    .where(and(eq(threadRuns.threadId, traces.threadId), gt(threadRuns.expiresAt, sql`now()`)));
  // 사이에 끼어든 실행을 잘못 건드리지 않게 확인과 변경을 쿼리 하나로 한다
  const broken = db.$with("broken").as(
    db
      .update(traces)
      .set({ status: "error" })
      .where(and(eq(traces.status, "running"), notExists(alive), scope))
      .returning({ id: traces.id }),
  );
  try {
    await db
      .with(broken)
      .update(spans)
      .set({ status: "error", error: BROKEN_MESSAGE })
      .where(and(eq(spans.status, "running"), inArray(spans.traceId, db.select({ id: broken.id }).from(broken))));
  } catch (error) {
    console.error("끊긴 실행 기록을 정리하지 못했습니다.", error);
  }
}
