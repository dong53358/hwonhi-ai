import { and, eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { threads } from "./db/schema";

/** 없는 대화와 남의 대화를 구분하지 않는다. 구분하면 그 ID의 대화가 있다는 것을 알려주게 된다. */
export class ThreadNotFoundError extends Error {
  name = "ThreadNotFoundError";
  message = "대화를 찾을 수 없어요. 새 대화를 시작해 주세요.";
}

/** 이 방문자의 대화가 아니면 에러를 던진다 */
export async function requireThread(id: string, visitorId: string) {
  const [own] = await getDb()
    .select({ id: threads.id })
    .from(threads)
    .where(and(eq(threads.id, id), eq(threads.visitorId, visitorId)));
  if (!own) throw new ThreadNotFoundError();
}

/** 처음 질문한 방문자를 주인으로 정한다. 이미 주인이 있으면 그 주인만 통과한다. */
export async function claimThread(id: string, visitorId: string) {
  const [created] = await getDb().insert(threads).values({ id, visitorId }).onConflictDoNothing().returning({ id: threads.id });
  if (!created) await requireThread(id, visitorId);
}
