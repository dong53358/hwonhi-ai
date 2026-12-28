import { inArray } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { threads } from "@/server/db/schema";
import { claimThread, requireThread, ThreadNotFoundError } from "./threads";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const [first, second] = [`test-${crypto.randomUUID()}`, `test-${crypto.randomUUID()}`];
const [mine, other] = [crypto.randomUUID(), crypto.randomUUID()];

afterAll(async () => {
  await getDb().delete(threads).where(inArray(threads.id, [first, second]));
  await getPool().end();
});

test("처음 질문한 방문자가 주인이 되고, 다른 방문자는 쓸 수 없다", async () => {
  await expect(requireThread(first, mine)).rejects.toThrow(ThreadNotFoundError);
  await claimThread(first, mine);
  await claimThread(first, mine);
  await requireThread(first, mine);
  await expect(claimThread(first, other)).rejects.toThrow(ThreadNotFoundError);
  await expect(requireThread(first, other)).rejects.toThrow(ThreadNotFoundError);
});

test("둘이 동시에 질문해도 주인은 한 명이다", async () => {
  const results = await Promise.allSettled([claimThread(second, mine), claimThread(second, other)]);
  expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
});
