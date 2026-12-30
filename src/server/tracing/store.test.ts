import { eq, sql } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { createCheckpointer } from "@/server/agent/checkpointer";
import { createChat } from "@/server/agent/chat";
import { createFakeServices } from "@/server/agent/fake-services";
import { createMemoryThreadLock } from "@/server/agent/memory-thread-lock";
import { createDbThreadLock, type ThreadLock } from "@/server/agent/thread-lock";
import { getDb, getPool } from "@/server/db/client";
import { spans, threadRuns, traces } from "@/server/db/schema";
import { claimThread, dropThread, listThreads } from "@/server/threads";
import { getTrace } from "./queries";
import { dbTraceStore } from "./store";

// 실제 Postgres에 저장한다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const ADMIN = { visitorId: crypto.randomUUID(), isAdmin: true };
const threadId = `test-${crypto.randomUUID()}`;
const stoppedThreadId = `test-${crypto.randomUUID()}`;
const brokenTextThreadId = `test-${crypto.randomUUID()}`;

/** 중단은 바로 알리고, 잠금은 DB에도 둔다. DB에 없으면 동시에 도는 다른 테스트가 이 기록을 끊긴 것으로 보고 정리한다. */
function createLock(): ThreadLock {
  const [memory, db] = [createMemoryThreadLock(), createDbThreadLock()];
  return { ...memory, run: (id, work) => memory.run(id, (signal) => db.run(id, () => work(signal))) };
}

afterAll(async () => {
  for (const id of [threadId, stoppedThreadId, brokenTextThreadId]) {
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

test("Postgres가 받지 않는 글자가 문서에 있어도 모든 단계를 끝까지 저장한다", async () => {
  const services = createFakeServices();
  const readPages: typeof services.readPages = async ([url]) => [{ url, title: "제목", result: "full", content: "가\0나\ud83d" }];
  const chat = createChat(createCheckpointer(), dbTraceStore, { ...services, readPages }, createLock());
  const { traceId } = await chat.ask(brokenTextThreadId, "https://a.com/ 요약해줘");
  const trace = (await getTrace(ADMIN, traceId))!;
  expect(trace.spans.map((s) => s.status)).toEqual(trace.spans.map(() => "success"));
  expect(trace.spans.filter((s) => s.kind === "node").map((s) => s.name)).toEqual(["agent", "useTools", "agent"]);
  expect(trace.spans.find((s) => s.name === "readPage")!.output).toMatchObject([{ content: "가나\ufffd" }]);
});

test("대화를 지우면 대화, 실행 기록, 대화 기억이 어디에도 남지 않고, 답을 만드는 중에는 지우지 못한다", async () => {
  const chat = createChat(createCheckpointer(), dbTraceStore, createFakeServices(), createLock());
  const [id, kept, visitor] = [`test-${crypto.randomUUID()}`, `test-${crypto.randomUUID()}`, crypto.randomUUID()];
  const remove = (id: string) => chat.remove(id, () => dropThread(id));
  const count = async (id: string, traceId: string) => {
    const checkpoints = await Promise.all(
      ["checkpoints", "checkpoint_blobs", "checkpoint_writes"].map(async (table) => {
        const { rows } = await getDb().execute(sql`SELECT count(*)::int AS n FROM ${sql.identifier("langgraph")}.${sql.identifier(table)} WHERE thread_id = ${id}`);
        return rows[0].n as number;
      }),
    );
    return [
      ...checkpoints,
      await getDb().$count(traces, eq(traces.threadId, id)),
      await getDb().$count(spans, eq(spans.traceId, traceId)),
      await getDb().$count(threadRuns, eq(threadRuns.threadId, id)),
    ];
  };
  for (const thread of [id, kept]) await claimThread(thread, visitor, "서울 전시 알려줘");

  let refused: unknown;
  const { traceId } = await chat.ask(id, "서울 전시 알려줘", {
    onText: () => {
      refused ??= remove(id).catch((error: Error) => error.message);
    },
  });
  expect(await refused).toBe("답변을 만들고 있어요. 답변이 끝난 뒤 지워 주세요.");
  const other = await chat.ask(kept, "서울 전시 알려줘");
  const before = await count(id, traceId);
  expect(before.slice(0, 5).every((n) => n > 0)).toBe(true);
  const untouched = await count(kept, other.traceId);

  await remove(id);
  expect(await count(id, traceId)).toEqual([0, 0, 0, 0, 0, 0]);
  expect((await chat.load(id)).turns).toEqual([]);
  // 다른 대화는 그대로다
  expect(await count(kept, other.traceId)).toEqual(untouched);
  expect((await listThreads(visitor)).map((t) => t.id)).toEqual([kept]);
  await remove(kept);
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
    "agent success",
    "askUser waiting",
    "askUser success",
    "agent success",
    "useTools success",
    "agent success",
  ]);
  expect(trace.spans.find((s) => s.kind === "tool")).toMatchObject({ name: "webSearch", input: { query: "노트북 추천해줘" }, model: null });
  expect(trace.spans.find((s) => s.kind === "llm")).toMatchObject({ model: "fake-model", inputTokens: 100, outputTokens: 20 });
  // 되묻기, 검색, 답변으로 세 번 부른다
  expect(trace.tokens).toEqual({ input: 300, output: 60 });
});
