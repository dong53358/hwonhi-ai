import { inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { spans, threads, traces } from "@/server/db/schema";
import { NO_FILTER, type TraceFilter } from "@/shared/trace-filter";
import { getTrace, listTraces, THREADS_PER_PAGE } from "./queries";

// 실제 Postgres를 쓴다. npm run db:up과 db:setup이 먼저 필요하다.
if (!process.env.DATABASE_URL) process.loadEnvFile();

const run = crypto.randomUUID();
const ADMIN = { visitorId: crypto.randomUUID(), isAdmin: true };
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
const singles = Array.from({ length: THREADS_PER_PAGE }, (_, i) => row(`single-${i}`, `질문 ${i}`, i + 1));

// 질문에 run을 넣어 이 테스트의 기록만 검색한다. 시각은 한국 시각으로 2020년 1월 2일이다.
const kst = (time: string) => new Date(`2020-01-02T${time}+09:00`);
const searchable = [
  { ...row("a", `${run} 배송 100%`, 0), startedAt: kst("09:00:00"), answer: "대전 물류센터", nickname: `민수 ${run}` },
  { ...row("a", `${run} 환불`, 0), startedAt: kst("09:30:59"), status: "waiting" as const },
  { ...row("b", `${run} 없는 주문`, 0), startedAt: kst("09:31:00") },
  { ...row("c", `${run} 고장`, 0), startedAt: kst("10:00:00"), status: "error" as const },
];
const rows = [...old, ...singles, ...searchable];

async function search(filter: Partial<TraceFilter>) {
  const { traces: found, threadCount } = await listTraces(ADMIN, { ...NO_FILTER, q: run, ...filter });
  const names = (list: typeof found) => list.map((t) => t.question.replace(`${run} `, ""));
  return { threadCount, all: names(found), matched: names(found.filter((t) => t.matched)) };
}

beforeAll(async () => {
  await getDb().insert(traces).values(rows);
  await getDb().insert(spans).values({
    id: crypto.randomUUID(),
    traceId: searchable[2].id,
    kind: "tool",
    name: "getOrder",
    status: "error",
    startedAt: searchable[2].startedAt,
  });
});

afterAll(async () => {
  await getDb().delete(traces).where(inArray(traces.id, rows.map((r) => r.id)));
  await getDb().delete(threads).where(like(threads.id, `test-${run}-%`));
  await getPool().end();
});

test("최근에 질문한 대화부터, 대화 안에서는 질문한 순서대로, 대화 수만큼만 나눠 돌려준다", async () => {
  const expected = [...old, ...singles.slice(1).reverse()].map((r) => r.id);
  const first = await listTraces(ADMIN);
  expect(first.traces.map((t) => t.id)).toEqual(expected);
  expect(first.page).toBe(1);
  // 밀려난 대화는 다음 페이지에 나온다
  const second = await listTraces(ADMIN, { ...NO_FILTER, page: 2 });
  expect(second.traces[0].id).toBe(singles[0].id);
  // 없는 페이지를 열면 마지막 페이지를 보여준다
  const { page, pageCount } = await listTraces(ADMIN, { ...NO_FILTER, page: 99999 });
  expect(page).toBe(pageCount);
});

test("맞는 질문이 있는 대화를 통째로 돌려주고, 맞는 질문을 표시한다", async () => {
  expect(await search({ status: "waiting" })).toEqual({ threadCount: 1, all: ["배송 100%", "환불"], matched: ["환불"] });
  expect(await search({ status: "canceled" })).toEqual({ threadCount: 0, all: [], matched: [] });
});

test("실패를 고르면 도구만 실패한 질문도 찾는다", async () => {
  expect((await search({ status: "error" })).matched).toEqual(["고장", "없는 주문"]);
});

test("검색어의 %와 _는 글자 그대로 찾고, 답변에서도 찾는다", async () => {
  expect((await search({ q: `${run} 배송 100%` })).matched).toEqual(["배송 100%"]);
  expect((await search({ q: `${run}_배송` })).matched).toEqual([]);
  const found = await listTraces(ADMIN, { ...NO_FILTER, q: "대전 물류", from: "2020-01-02T09:00", to: "2020-01-02T09:00" });
  expect(found.traces.filter((t) => t.matched).map((t) => t.id)).toEqual([searchable[0].id]);
});

test("닉네임으로 찾고, 닉네임이 없는 기록은 null로 돌려준다", async () => {
  const { traces: found } = await listTraces(ADMIN, { ...NO_FILTER, q: `민수 ${run}` });
  expect(found.map(({ nickname, matched }) => [nickname, matched])).toEqual([[`민수 ${run}`, true], [null, false]]);
  expect((await getTrace(ADMIN, searchable[0].id))?.nickname).toBe(`민수 ${run}`);
});

test("날짜와 시각으로 찾고, 끝 시각의 1분을 포함한다", async () => {
  expect((await search({ from: "2020-01-02T09:30", to: "2020-01-02T09:30" })).matched).toEqual(["환불"]);
  expect((await search({ from: "2020-01-02T09:31" })).matched).toEqual(["고장", "없는 주문"]);
  expect((await search({ to: "2020-01-01T23:59" })).matched).toEqual([]);
});

test("상세에서 같은 대화의 앞뒤 질문을 알려준다", async () => {
  const [first, second, third] = old.map(({ id, question }) => ({ id, question }));
  expect((await getTrace(ADMIN, first.id))?.thread).toEqual({ index: 0, count: 3, previous: null, next: second });
  expect((await getTrace(ADMIN, second.id))?.thread).toEqual({ index: 1, count: 3, previous: first, next: third });
  expect((await getTrace(ADMIN, singles[0].id))?.thread).toEqual({ index: 0, count: 1, previous: null, next: null });
});

test("자기 대화와 공개 샘플만 목록과 상세에 보이고, 주인의 방문자 ID는 나가지 않는다", async () => {
  const [mine, other] = [crypto.randomUUID(), crypto.randomUUID()];
  const [a, , b, c] = searchable;
  // c에는 주인이 없다
  await getDb().insert(threads).values([
    { id: a.threadId, visitorId: mine },
    { id: b.threadId, visitorId: other },
    { id: old[0].threadId, visitorId: other, isSample: true },
  ]);
  const as = (visitorId: string) => ({ visitorId, isAdmin: false });
  const list = async (visitorId: string) => {
    const page = await listTraces(as(visitorId));
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`${mine}|${other}`));
    return { threadCount: page.threadCount, threads: [...new Set(page.traces.map((t) => `${t.threadId} ${t.isSample}`))] };
  };
  const sample = `${old[0].threadId} true`;
  expect(await list(mine)).toEqual({ threadCount: 2, threads: [sample, `${a.threadId} false`] });
  expect(await list(other)).toEqual({ threadCount: 2, threads: [sample, `${b.threadId} false`] });
  expect(await list(crypto.randomUUID())).toEqual({ threadCount: 1, threads: [sample] });
  // 검색 조건으로도 남의 대화가 있는지 알 수 없다
  expect(await listTraces(as(mine), { ...NO_FILTER, q: `${run} 없는 주문` })).toMatchObject({ threadCount: 0, traces: [] });

  expect((await getTrace(as(mine), a.id))?.id).toBe(a.id);
  expect(await getTrace(as(mine), b.id)).toBeNull();
  expect(await getTrace(as(mine), c.id)).toBeNull();
  const detail = await getTrace(as(mine), old[0].id);
  expect(detail?.id).toBe(old[0].id);
  expect(JSON.stringify(detail)).not.toContain(other);
});
