import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { traces } from "@/server/db/schema";
import { getTrace, listTraces, THREAD_LIST_LIMIT } from "./queries";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const run = crypto.randomUUID();
// 개발하며 쌓인 기록보다 항상 최근이 되도록 먼 미래로 둔다
const at = (minute: number) => new Date(Date.UTC(2999, 0, 1, 0, minute));
const row = (thread: string, question: string, minute: number) => ({
  id: crypto.randomUUID(),
  threadId: `test-${run}-${thread}`,
  question,
  status: "success" as const,
  startedAt: at(minute),
  endedAt: at(minute),
});

// "오래된 대화"는 먼저 시작했지만 마지막 질문이 가장 최근이다
const old = [row("old", "하나", 0), row("old", "둘", 50), row("old", "셋", 100)];
const singles = Array.from({ length: THREAD_LIST_LIMIT }, (_, i) => row(`single-${i}`, `질문 ${i}`, i + 1));
const rows = [...old, ...singles];

beforeAll(async () => {
  await getDb().insert(traces).values(rows);
});

afterAll(async () => {
  await getDb().delete(traces).where(inArray(traces.id, rows.map((r) => r.id)));
  await getPool().end();
});

test("최근에 질문한 대화부터, 대화 안에서는 질문한 순서대로, 대화 수만큼만 돌려준다", async () => {
  const expected = [...old, ...singles.slice(1).reverse()].map((r) => r.id);
  expect((await listTraces()).map((t) => t.id)).toEqual(expected);
});

test("상세에서 같은 대화의 앞뒤 질문을 알려준다", async () => {
  const [first, second, third] = old.map(({ id, question }) => ({ id, question }));
  expect((await getTrace(first.id))?.thread).toEqual({ index: 0, count: 3, previous: null, next: second });
  expect((await getTrace(second.id))?.thread).toEqual({ index: 1, count: 3, previous: first, next: third });
  expect((await getTrace(singles[0].id))?.thread).toEqual({ index: 0, count: 1, previous: null, next: null });
});
