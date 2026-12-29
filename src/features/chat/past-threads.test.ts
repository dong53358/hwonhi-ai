import { beforeEach, expect, test, vi } from "vitest";
import type { PastThread } from "@/shared/chat";

let replies: PromiseWithResolvers<Response>[];
let pastThreads: typeof import("./past-threads").pastThreads;

beforeEach(async () => {
  replies = [];
  vi.stubGlobal("fetch", () => {
    replies.push(Promise.withResolvers());
    return replies.at(-1)!.promise;
  });
  // 받아 둔 목록이 다음 테스트에 남지 않게 한다
  vi.resetModules();
  ({ pastThreads } = await import("./past-threads"));
});

const thread = (id: string, askedAt: number): PastThread => ({ id, title: `질문 ${id}`, askedAt, waiting: false });
const reply = (index: number, ...threads: PastThread[]) => replies[index].resolve(Response.json(threads));
const ids = () => pastThreads.get().threads?.map((t) => t.id);

test("방금 질문한 대화는 서버의 목록에 아직 없어도 맨 위에 보인다", async () => {
  const loading = pastThreads.refresh();
  pastThreads.addAsked("new", "새 질문");
  expect(pastThreads.get().threads).toBeNull();
  reply(0, thread("a", 2), thread("b", 1));
  await loading;
  expect(ids()).toEqual(["new", "a", "b"]);

  const finishing = pastThreads.finishAsked("new");
  reply(1, { ...thread("new", 3), waiting: true }, thread("a", 2), thread("b", 1));
  await finishing;
  expect(pastThreads.get().threads?.[0]).toMatchObject({ id: "new", askedAt: 3, waiting: true });
});

test("늦게 온 앞의 결과가 새 목록을 덮지 않는다", async () => {
  const [first, second] = [pastThreads.refresh(), pastThreads.refresh()];
  reply(1, thread("new", 2));
  await second;
  reply(0, thread("old", 1));
  await first;
  expect(ids()).toEqual(["new"]);
});

test("다시 불러오지 못해도 받아 둔 목록과 방금 질문한 대화는 남는다", async () => {
  const loading = pastThreads.refresh();
  reply(0, thread("a", 1));
  await loading;
  pastThreads.addAsked("new", "새 질문");
  const finishing = pastThreads.finishAsked("new");
  replies[1].reject(new TypeError("fetch failed"));
  await finishing;
  expect(pastThreads.get().failed).toBe(true);
  expect(ids()).toEqual(["new", "a"]);
});

test("지운 대화는 바로 빠지고, 지우기 전에 부른 목록이 늦게 와도 되살아나지 않는다", async () => {
  const loading = pastThreads.refresh();
  reply(0, thread("a", 2), thread("b", 1));
  await loading;
  const stale = pastThreads.refresh();
  const removing = pastThreads.remove("a");
  replies[2].resolve(new Response(null, { status: 204 }));
  await removing;
  expect(ids()).toEqual(["b"]);
  reply(1, thread("a", 2), thread("b", 1));
  await stale;
  expect(ids()).toEqual(["b"]);
});

test("이미 없는 대화는 지운 것으로 보고, 지우지 못하면 이유를 알리고 목록에 남긴다", async () => {
  const loading = pastThreads.refresh();
  reply(0, thread("a", 2), thread("b", 1));
  await loading;
  const refused = pastThreads.remove("a");
  replies[1].resolve(Response.json({ error: "답변이 끝난 뒤 지워 주세요." }, { status: 409 }));
  await expect(refused).rejects.toThrow("답변이 끝난 뒤 지워 주세요.");
  expect(ids()).toEqual(["a", "b"]);
  const gone = pastThreads.remove("a");
  replies[2].resolve(Response.json({ error: "없음" }, { status: 404 }));
  await gone;
  expect(ids()).toEqual(["b"]);
});
