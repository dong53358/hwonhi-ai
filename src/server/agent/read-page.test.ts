import { afterEach, expect, test, vi } from "vitest";
import { cleanPage, describePages, PageError, pickUrls, readTavily, urlsIn } from "./read-page";

afterEach(() => vi.restoreAllMocks());

test.each([
  ["https://nextjs.org/docs 요약해줘", ["https://nextjs.org/docs"]],
  ["https://nextjs.org/docs를 요약해줘", ["https://nextjs.org/docs"]],
  ["(https://a.com/b). 그리고 https://a.com/b, http://c.com/?q=1&r=2#d!", ["https://a.com/b", "http://c.com/?q=1&r=2#d"]],
  ["https://ko.wikipedia.org/wiki/A_(B) 읽어줘", ["https://ko.wikipedia.org/wiki/A_(B)"]],
  // 주소에 든 한글은 조사로 보지 않는다
  ["https://a.com/entry/관람-가이드", [encodeURI("https://a.com/entry/관람-가이드")]],
  ["https:// 와 https://localhost 와 ftp://a.com 와 nextjs.org", []],
])("글에서 주소를 찾는다: %s", (text, urls) => {
  expect(urlsIn(text)).toEqual(urls);
});

test("AI가 고른 번호를 주소로 바꾸고, 없는 번호와 겹치는 번호는 뺀다", () => {
  expect(pickUrls({ numbers: [2, 1, 2, 0, -1, 9] }, ["가", "나"])).toEqual(["나", "가"]);
  expect(pickUrls({ numbers: "1" }, ["가"])).toEqual([]);
  expect(pickUrls({ url: "https://evil.com" }, ["가"])).toEqual([]);
});

test("그림과 링크의 주소를 지우고 글은 남긴다", () => {
  expect(cleanPage("![그림](https://a.com/1.png)\n\n\n[요금표](https://a.com)  1,000원\u200b")).toBe("요금표 1,000원");
});

const respond = (results: unknown[], status = 200) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ results }, { status }));

test("받은 순서와 상관없이 넘긴 순서로 돌려주고, 열지 못하거나 빈 문서는 실패로 표시한다", async () => {
  respond([{ url: "https://b.com", raw_content: "나" }, { url: "https://a.com/", title: "가 제목", raw_content: "가" }, { url: "https://d.com/", raw_content: " " }]);
  expect(await readTavily(["https://a.com/", "https://b.com/", "https://c.com/", "https://d.com/"])).toEqual([
    { url: "https://a.com/", title: "가 제목", result: "full", content: "가" },
    { url: "https://b.com/", title: "https://b.com/", result: "full", content: "나" },
    { url: "https://c.com/", title: "https://c.com/", result: "failed", content: "" },
    { url: "https://d.com/", title: "https://d.com/", result: "failed", content: "" },
  ]);
});

test("글자 수는 연 문서끼리 나눠 쓴다", async () => {
  const long = (url: string) => ({ url, raw_content: "가".repeat(30_000) });
  const urls = ["https://a.com/", "https://b.com/", "https://c.com/"];
  respond([long(urls[0])]);
  expect((await readTavily(urls)).map((p) => [p.result, p.content.length])).toEqual([["cut", 24_000], ["failed", 0], ["failed", 0]]);
  respond(urls.map(long));
  expect((await readTavily(urls)).map((p) => p.content.length)).toEqual([8_000, 8_000, 8_000]);
});

test("이모지 한가운데서 잘리면 반만 남기지 않는다", async () => {
  respond([{ url: "https://a.com/", raw_content: `${"가".repeat(23_999)}😀나` }]);
  const [page] = await readTavily(["https://a.com/"]);
  expect(page).toMatchObject({ result: "cut", content: "가".repeat(23_999) });
});

test("괄호가 든 링크와 그림의 주소도 지운다", () => {
  expect(cleanPage("[수성](https://a.com/수성_(행성)) [![그림](a.png)](https://a.com) 끝")).toBe("수성 끝");
});

test.each(["[", "![", "[](", "[](a(", "\n\r"])("닫지 않은 %j가 아주 많은 문서도 금방 정리한다", (part) => {
  const start = performance.now();
  cleanPage(part.repeat(200_000));
  expect(performance.now() - start).toBeLessThan(1000);
});

test.each([
  ["하나도 열지 못함", async () => Response.json({ results: [], failed_results: [{ url: "https://a.com/", error: "404" }] })],
  ["거절", async () => Response.json({ detail: "한도 초과" }, { status: 432 })],
  ["알 수 없는 응답", async () => new Response("<html>")],
  ["연결 실패", async () => Promise.reject(new TypeError("fetch failed"))],
])("문서를 읽지 못한 이유는 모두 PageError다: %s", async (_, respondWith) => {
  vi.spyOn(globalThis, "fetch").mockImplementation(respondWith);
  await expect(readTavily(["https://a.com/"])).rejects.toBeInstanceOf(PageError);
});

test("중단하면 읽기 요청도 멈춘다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
    (_, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
  );
  const controller = new AbortController();
  const reading = readTavily(["https://a.com/"], controller.signal);
  controller.abort();
  await expect(reading).rejects.toBeInstanceOf(PageError);
  expect(fetch.mock.calls[0][1]!.signal!.aborted).toBe(true);
});

test("번호는 앞에서 찾은 문서에 이어 붙이고, 열지 못한 문서에는 붙이지 않는다", () => {
  const page = (url: string, result: "full" | "cut" | "failed") => ({ url, title: `${url} 제목`, result, content: "본문" });
  const text = describePages([page("가", "full"), page("나", "failed"), page("다", "cut")], 5);
  expect(text).toContain("[6] 가 제목\n가\n본문");
  expect(text).toContain("나\n열지 못했다");
  expect(text).toContain("[7] 다 제목\n다\n본문\n(길어서 뒷부분은 읽지 않았다)");
});
