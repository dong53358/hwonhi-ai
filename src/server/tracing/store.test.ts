import { eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { createCheckpointer } from "@/server/agent/checkpointer";
import { createChat } from "@/server/agent/chat";
import { createFakeServices } from "@/server/agent/fake-services";
import { createMemoryThreadLock } from "@/server/agent/memory-thread-lock";
import { createDbThreadLock, type ThreadLock } from "@/server/agent/thread-lock";
import { getDb, getPool } from "@/server/db/client";
import { traces } from "@/server/db/schema";
import { getTrace } from "./queries";
import { dbTraceStore } from "./store";

// 실제 Postgres에 저장한다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const ADMIN = { visitorId: crypto.randomUUID(), isAdmin: true };
const threadId = `test-${crypto.randomUUID()}`;
const stoppedThreadId = `test-${crypto.randomUUID()}`;

/** 중단은 바로 알리고, 잠금은 DB에도 둔다. DB에 없으면 동시에 도는 다른 테스트가 이 기록을 끊긴 것으로 보고 정리한다. */
function createLock(): ThreadLock {
  const [memory, db] = [createMemoryThreadLock(), createDbThreadLock()];
  return { ...memory, run: (id, work) => memory.run(id, (signal) => db.run(id, () => work(signal))) };
}

afterAll(async () => {
  for (const id of [threadId, stoppedThreadId]) {
    await getDb().delete(traces).where(eq(traces.threadId, id));
    await createCheckpointer().deleteThread(id);
  }
  await getPool().end();
});

test("중단하면 쓰던 답변까지 저장하고, 다음 질문이 이어진다", async () => {
  const chat = createChat(createCheckpointer(), dbTraceStore, createFakeServices(), createLock());
  const stopped = await chat.ask(stoppedThreadId, "서울 전시 알려줘", { onText: () => chat.stop(stoppedThreadId) });
  expect(stopped.status).toBe("canceled");
  const trace = (await getTrace(ADMIN, stopped.traceId))!;
  expect(trace).toMatchObject({ status: "canceled", answer: "‘서울 전", failedTools: 0 });
  expect(trace.spans.every((s) => s.endedAt !== null)).toBe(true);

  await chat.ask(stoppedThreadId, "안녕하세요");
  expect((await chat.load(stoppedThreadId)).turns).toMatchObject([
    { answer: "‘서울 전", stopped: true, sources: [{}, {}] },
    { question: "안녕하세요", stopped: false },
  ]);
});

test("서버가 바뀌어도 같은 trace에 이어서 저장한다", async () => {
  const createServer = () => createChat(createCheckpointer(), dbTraceStore, createFakeServices(), createLock());
  const asked = await createServer().ask(threadId, "노트북 추천해줘", { nickname: "민수" });
  const load = () => getDb().select().from(traces).where(eq(traces.threadId, threadId));
  expect(await load()).toMatchObject([{ id: asked.traceId, nickname: "민수", status: "waiting", endedAt: null }]);

  // 새로 만들면 메모리에 남은 것이 없으므로 서버를 재시작한 것과 같다
  await createServer().choose(threadId, "사무용");
  expect(await load()).toMatchObject([{ id: asked.traceId, status: "success", answer: expect.stringContaining("사무용") }]);

  const trace = (await getTrace(ADMIN, asked.traceId))!;
  expect(trace.spans.filter((s) => s.kind === "node").map((s) => `${s.name} ${s.status}`)).toEqual([
    "judge success",
    "askUser waiting",
    "askUser success",
    "judge success",
    "searchWeb success",
    "reply success",
  ]);
  expect(trace.spans.find((s) => s.kind === "tool")).toMatchObject({ name: "webSearch", input: { query: "노트북 추천해줘" }, model: null });
  expect(trace.spans.find((s) => s.kind === "llm")).toMatchObject({ model: "fake-model", inputTokens: 100, outputTokens: 20 });
  // 판단 두 번과 답변 한 번
  expect(trace.tokens).toEqual({ input: 300, output: 60 });
});
