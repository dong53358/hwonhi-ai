import { and, eq, sql, sum } from "drizzle-orm";
import { MAX_DAILY_QUESTIONS, type QuestionUsage } from "@/shared/chat";
import { getDb } from "./db/client";
import { questionUsage } from "./db/schema";

/** 웹 검색이 한 달 1,000번까지 무료라, 하루로 나눈 33번보다 조금 적게 둔다. 가짜 AI는 무료 한도를 쓰지 않는다. */
export const MAX_DAILY_TOTAL = process.env.FAKE_AI === "1" ? 1000 : 30;

/** 개발 서버(npm run dev)에서는 세지도 막지도 않는다 */
export const isLimited = () => process.env.NODE_ENV === "production";

/** 메시지를 화면에 그대로 보여준다 */
export class QuestionLimitError extends Error {
  name = "QuestionLimitError";
}

const isoDate = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Seoul" });

/** 서버가 어느 나라에 있어도 한국 시간 자정에 날짜가 바뀐다 */
export const koreanDay = (now: Date) => isoDate.format(now);

type Queryable = Pick<ReturnType<typeof getDb>, "select">;

async function countToday(db: Queryable, day: string, visitorId: string) {
  const [row] = await db
    .select({
      used: sql`coalesce(${sum(questionUsage.count)} filter (where ${questionUsage.visitorId} = ${visitorId}), 0)`.mapWith(Number),
      total: sql`coalesce(${sum(questionUsage.count)}, 0)`.mapWith(Number),
    })
    .from(questionUsage)
    .where(eq(questionUsage.day, day));
  return row;
}

export async function readUsage(visitorId: string, now = new Date()): Promise<Omit<QuestionUsage, "regionBlocked">> {
  const { used, total } = await countToday(getDb(), koreanDay(now), visitorId);
  return { used, limit: MAX_DAILY_QUESTIONS, totalFull: total >= MAX_DAILY_TOTAL };
}

/**
 * 질문 하나를 센다. 한도를 넘으면 세지 않고 에러를 던진다. AI와 검색을 부르기 전에 불러야 한다.
 * 확인하고 더하는 사이에 다른 질문이 끼어들면 한도를 넘으므로, 그날의 질문을 한 번에 하나씩 처리한다.
 */
export async function countQuestion(visitorId: string, now = new Date()) {
  const day = koreanDay(now);
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`question_usage:${day}`}))`);
    const { used, total } = await countToday(tx, day, visitorId);
    if (used >= MAX_DAILY_QUESTIONS) {
      throw new QuestionLimitError(`오늘 질문 ${MAX_DAILY_QUESTIONS}번을 모두 썼어요. 내일 다시 물어볼 수 있어요.`);
    }
    if (total >= MAX_DAILY_TOTAL) {
      throw new QuestionLimitError("오늘 사이트 전체 질문이 모두 찼어요. 내일 다시 물어볼 수 있어요.");
    }
    if (used === 0) await tx.insert(questionUsage).values({ day, visitorId, count: 1 });
    else {
      await tx
        .update(questionUsage)
        .set({ count: used + 1 })
        .where(and(eq(questionUsage.day, day), eq(questionUsage.visitorId, visitorId)));
    }
  });
}
