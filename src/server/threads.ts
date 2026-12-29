import { and, desc, eq } from "drizzle-orm";
import type { PastThread } from "@/shared/chat";
import { getDb } from "./db/client";
import { threads, traces } from "./db/schema";

export const MAX_PAST_THREADS = 50;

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

/** 처음 질문한 방문자를 주인으로 정하고 그 질문을 제목으로 둔다. 이미 주인이 있으면 그 주인만 통과한다. 새로 만들었으면 true */
export async function claimThread(id: string, visitorId: string, title: string) {
  const [created] = await getDb().insert(threads).values({ id, visitorId, title }).onConflictDoNothing().returning({ id: threads.id });
  if (!created) await requireThread(id, visitorId);
  return created !== undefined;
}

/** 대화와 그 실행 기록을 지운다. 단계(spans)는 실행 기록과 함께 지워진다. */
export async function dropThread(id: string) {
  await getDb().transaction(async (tx) => {
    await tx.delete(traces).where(eq(traces.threadId, id));
    await tx.delete(threads).where(eq(threads.id, id));
  });
}

/**
 * 새 질문을 받았다고 남긴다. 첫 질문을 고치면 제목도 바뀐다.
 * 주인을 확인한 뒤에 다른 탭에서 대화를 지웠으면 에러를 던진다. 그대로 답하면 주인 없는 기록이 남아 지울 수 없다.
 */
export async function saveAsked(id: string, title: string) {
  const [asked] = await getDb()
    .update(threads)
    .set({ title, lastAskedAt: new Date(), waiting: false })
    .where(eq(threads.id, id))
    .returning({ id: threads.id });
  if (!asked) throw new ThreadNotFoundError();
}

/** 목록에 보이는 표시일 뿐이므로, 저장하지 못해도 이미 만든 답변은 내보낸다 */
export async function saveWaiting(id: string, waiting: boolean) {
  try {
    await getDb().update(threads).set({ waiting }).where(eq(threads.id, id));
  } catch (error) {
    console.error("응답 대기 여부를 저장하지 못했습니다.", error);
  }
}

/** 이 방문자의 대화를 최근에 질문한 순서로 돌려준다 */
export async function listThreads(visitorId: string): Promise<PastThread[]> {
  const rows = await getDb()
    .select({ id: threads.id, title: threads.title, lastAskedAt: threads.lastAskedAt, waiting: threads.waiting })
    .from(threads)
    .where(eq(threads.visitorId, visitorId))
    .orderBy(desc(threads.lastAskedAt), threads.id)
    .limit(MAX_PAST_THREADS);
  return rows.map(({ lastAskedAt, ...thread }) => ({ ...thread, askedAt: lastAskedAt.getTime() }));
}
