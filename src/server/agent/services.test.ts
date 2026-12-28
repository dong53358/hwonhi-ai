import { AIMessageChunk, HumanMessage } from "@langchain/core/messages";
import { afterEach, expect, test, vi } from "vitest";
import { createFakeServices } from "./fake-services";
import { callModel, ModelUnavailableError, streamModel } from "./model";
import { searchTavily, WebSearchError } from "./web-search";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function failWith(error: unknown) {
  const { model } = createFakeServices();
  vi.spyOn(model, "invoke").mockRejectedValue(error);
  return callModel(model, [new HumanMessage("안녕")], {}).catch((e: unknown) => e);
}

const httpError = (statusCode: number, data?: unknown) => Object.assign(new Error("실패"), { statusCode, data });

test.each([
  ["하루 한도", httpError(429, { error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }), "오늘 쓸 수 있는"],
  ["1분 한도", httpError(429, { error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } }), "1분쯤 뒤"],
  ["과부하", httpError(503), "붐비고 있어요"],
  ["시간 초과", new DOMException("느림", "TimeoutError"), "제때 응답하지"],
])("모델을 쓸 수 없으면 이유를 알려준다: %s", async (_, error, message) => {
  const result = await failWith(error);
  expect(result).toBeInstanceOf(ModelUnavailableError);
  expect((result as Error).message).toContain(message);
});

test("키가 틀린 것 같은 우리 쪽 문제는 바꾸지 않고 그대로 던진다", async () => {
  const error = httpError(400);
  expect(await failWith(error)).toBe(error);
});

test("답변이 오래 걸려도 글자가 오고 있으면 기다리고, 끊기면 그만둔다", async () => {
  vi.useFakeTimers();
  const { model } = createFakeServices();
  // 20초마다 한 조각씩 세 번 오고, 그 뒤로는 아무것도 오지 않는다
  vi.spyOn(model, "stream").mockImplementation(async (_, options) => {
    async function* chunks() {
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20_000));
        yield new AIMessageChunk("글");
      }
      await new Promise((_, reject) => options!.signal!.addEventListener("abort", () => reject(options!.signal!.reason)));
    }
    return chunks() as never;
  });
  let ended = false;
  const result = streamModel(model, [new HumanMessage("안녕")])
    .catch((e: unknown) => e)
    .finally(() => (ended = true));
  await vi.advanceTimersByTimeAsync(85_000);
  expect(ended).toBe(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await result).toBeInstanceOf(ModelUnavailableError);
});

test("중단하면 검색 요청도 멈춘다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
    (_, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
  );
  const controller = new AbortController();
  const searching = searchTavily("검색어", controller.signal);
  controller.abort();
  await expect(searching).rejects.toBeInstanceOf(WebSearchError);
  expect(fetch.mock.calls[0][1]!.signal!.aborted).toBe(true);
});

test("검색 결과에서 필요한 값만 남기고, 웹 주소가 아닌 것은 뺀다", async () => {
  const results = [
    { title: "가", url: "https://a.com", content: "본문", score: 0.9 },
    { title: "나", url: "javascript:alert(1)", content: "본문" },
  ];
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ results }));
  expect(await searchTavily("검색어")).toEqual([{ title: "가", url: "https://a.com", content: "본문" }]);
});

test.each([
  ["거절", async () => Response.json({ detail: "한도 초과" }, { status: 432 })],
  ["알 수 없는 응답", async () => new Response("<html>")],
  ["연결 실패", async () => Promise.reject(new TypeError("fetch failed"))],
])("검색 서비스의 문제는 모두 WebSearchError다: %s", async (_, respond) => {
  vi.spyOn(globalThis, "fetch").mockImplementation(respond);
  await expect(searchTavily("검색어")).rejects.toBeInstanceOf(WebSearchError);
});
