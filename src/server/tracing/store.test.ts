import { asc, eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { createCheckpointer } from "@/server/agent/checkpointer";
import { createSupport } from "@/server/agent/support";
import { getDb, getPool } from "@/server/db/client";
import { spans, traces } from "@/server/db/schema";
import { dbTraceStore } from "./store";

// 실제 Postgres에 저장한다. npm run db:up과 db:setup이 먼저 필요하다.
process.env.TOOL_DELAY_MS = "0";
if (!process.env.DATABASE_URL) process.loadEnvFile();

const threadId = `test-${crypto.randomUUID()}`;

afterAll(async () => {
  await getDb().delete(traces).where(eq(traces.threadId, threadId));
  await createCheckpointer().deleteThread(threadId);
  await getPool().end();
});

test("서버가 바뀌어도 같은 trace에 이어서 저장한다", async () => {
  const asked = await createSupport(createCheckpointer(), dbTraceStore).ask(threadId, "주문 1002 환불해 주세요", { nickname: "민수" });
  const load = () => getDb().select().from(traces).where(eq(traces.threadId, threadId));
  expect(await load()).toMatchObject([{ id: asked.traceId, nickname: "민수", status: "waiting", endedAt: null }]);

  // 새로 만들면 메모리에 남은 것이 없으므로 서버를 재시작한 것과 같다
  await createSupport(createCheckpointer(), dbTraceStore).decide(threadId, true);
  expect(await load()).toMatchObject([
    { id: asked.traceId, status: "success", answer: "운동화 89,000원을 환불했어요." },
  ]);

  const rows = await getDb()
    .select()
    .from(spans)
    .where(eq(spans.traceId, asked.traceId))
    .orderBy(asc(spans.startedAt), asc(spans.id));
  expect(rows.filter((s) => s.kind === "node").map((s) => `${s.name} ${s.status}`)).toEqual([
    "classify success",
    "lookupOrder success",
    "checkRefund success",
    "waitForApproval waiting",
    "waitForApproval success",
    "processRefund success",
    "reply success",
  ]);
  expect(rows.find((s) => s.name === "refundOrder")).toMatchObject({
    kind: "tool",
    input: { orderId: "1002", amount: 89000 },
    output: { refunded: true },
  });
});
