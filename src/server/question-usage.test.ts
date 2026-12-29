import { inArray } from "drizzle-orm";
import { afterAll, beforeEach, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { questionUsage } from "@/server/db/schema";
import { MAX_DAILY_QUESTIONS } from "@/shared/chat";
import { countQuestion, koreanDay, MAX_DAILY_TOTAL, QuestionLimitError, readUsage } from "./question-usage";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

// 실제 기록과 섞이지 않게 지난 날짜로 센다. 두 시각은 한국 시간 자정의 바로 앞뒤다.
const beforeMidnight = new Date("2001-01-01T14:59:59Z");
const afterMidnight = new Date("2001-01-01T15:00:00Z");

const clear = () => getDb().delete(questionUsage).where(inArray(questionUsage.day, ["2001-01-01", "2001-01-02"]));

beforeEach(async () => {
  await clear();
});

afterAll(async () => {
  await clear();
  await getPool().end();
});

/** 동시에 질문하고 받아들인 개수를 센다 */
async function askAtOnce(visitorIds: string[]) {
  const results = await Promise.allSettled(visitorIds.map((id) => countQuestion(id, beforeMidnight)));
  for (const result of results) if (result.status === "rejected") expect(result.reason).toBeInstanceOf(QuestionLimitError);
  return results.filter((result) => result.status === "fulfilled").length;
}

test("한국 시간 자정에 날짜가 바뀐다", () => {
  expect([koreanDay(beforeMidnight), koreanDay(afterMidnight)]).toEqual(["2001-01-01", "2001-01-02"]);
});

test("한 명은 동시에 보내도 하루 5번까지만 묻고, 자정이 지나면 다시 물을 수 있다", async () => {
  const [visitor, other] = [crypto.randomUUID(), crypto.randomUUID()];
  expect(MAX_DAILY_QUESTIONS).toBe(5);
  expect(await readUsage(visitor, beforeMidnight)).toEqual({ used: 0, limit: 5, totalFull: false });
  expect(await askAtOnce(Array(12).fill(visitor))).toBe(5);
  // 막힌 질문은 세지 않는다
  expect(await readUsage(visitor, beforeMidnight)).toEqual({ used: 5, limit: 5, totalFull: false });
  await expect(countQuestion(visitor, beforeMidnight)).rejects.toThrow("오늘 질문 5번을 모두 썼어요");

  await countQuestion(other, beforeMidnight);
  await countQuestion(visitor, afterMidnight);
  expect(await readUsage(visitor, afterMidnight)).toMatchObject({ used: 1 });
});

test("여러 명이 동시에 보내도 사이트 전체에서 하루 30번까지만 받는다", async () => {
  expect(MAX_DAILY_TOTAL).toBe(30);
  expect(await askAtOnce(Array.from({ length: 40 }, () => crypto.randomUUID()))).toBe(30);
  const visitor = crypto.randomUUID();
  await expect(countQuestion(visitor, beforeMidnight)).rejects.toThrow("오늘 사이트 전체 질문이 모두 찼어요");
  expect(await readUsage(visitor, beforeMidnight)).toEqual({ used: 0, limit: 5, totalFull: true });
  expect(await readUsage(visitor, afterMidnight)).toMatchObject({ totalFull: false });
});
