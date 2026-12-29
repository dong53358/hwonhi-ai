import { inArray } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { threads } from "@/server/db/schema";
import { claimThread, dropThread, listThreads, requireThread, saveAsked, saveWaiting, ThreadNotFoundError } from "./threads";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const [first, second] = [`test-${crypto.randomUUID()}`, `test-${crypto.randomUUID()}`];
const [older, newer, foreign] = [1, 2, 3].map(() => `test-${crypto.randomUUID()}`);
const [mine, other] = [crypto.randomUUID(), crypto.randomUUID()];

afterAll(async () => {
  await getDb().delete(threads).where(inArray(threads.id, [first, second, older, newer, foreign]));
  await getPool().end();
});

test("처음 질문한 방문자가 주인이 되고, 다른 방문자는 쓸 수 없다", async () => {
  await expect(requireThread(first, mine)).rejects.toThrow(ThreadNotFoundError);
  await claimThread(first, mine, "첫 질문");
  await claimThread(first, mine, "다음 질문");
  await requireThread(first, mine);
  await expect(claimThread(first, other, "끼어들기")).rejects.toThrow(ThreadNotFoundError);
  await expect(requireThread(first, other)).rejects.toThrow(ThreadNotFoundError);
});

test("주인을 확인한 뒤에 지워진 대화에는 질문을 남길 수 없다", async () => {
  const id = `test-${crypto.randomUUID()}`;
  await claimThread(id, mine, "지울 질문");
  await dropThread(id);
  await expect(saveAsked(id, "늦은 질문")).rejects.toThrow(ThreadNotFoundError);
  await expect(requireThread(id, mine)).rejects.toThrow(ThreadNotFoundError);
});

test("둘이 동시에 질문해도 주인은 한 명이다", async () => {
  const results = await Promise.allSettled([claimThread(second, mine, "내 질문"), claimThread(second, other, "남의 질문")]);
  expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
});

test("목록에는 내 대화만 최근에 질문한 순서로 나온다", async () => {
  const [visitor, stranger] = [crypto.randomUUID(), crypto.randomUUID()];
  await claimThread(older, visitor, "먼저 한 질문");
  await claimThread(newer, visitor, "나중 질문");
  await claimThread(foreign, stranger, "남의 질문");
  expect((await listThreads(visitor)).map((t) => t.title)).toEqual(["나중 질문", "먼저 한 질문"]);

  // 다시 질문하면 위로 올라오고, 첫 질문을 고치면 제목이 바뀐다
  await saveAsked(older, "고친 질문");
  await saveWaiting(older, true);
  expect(await listThreads(visitor)).toMatchObject([
    { id: older, title: "고친 질문", waiting: true, askedAt: expect.any(Number) },
    { id: newer, title: "나중 질문", waiting: false },
  ]);
  await saveAsked(older, "고친 질문");
  expect((await listThreads(visitor))[0].waiting).toBe(false);
  expect(await listThreads(crypto.randomUUID())).toEqual([]);
});
