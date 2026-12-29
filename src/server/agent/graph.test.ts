import { AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import { Command, END, interrupt, isInterrupted, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import { expect, test, vi } from "vitest";
import { createFakeServices } from "./fake-services";
import { buildChatGraph, type Services } from "./graph";
import { ChatState, newQuestion } from "./state";
import { WebSearchError } from "./web-search";

/** 대화방 하나를 만들고, 답변과 함께 거쳐 간 노드 순서를 돌려준다 */
function openThread(services: Services = createFakeServices(), saver = new MemorySaver()) {
  const graph = buildChatGraph(saver, services);
  const config = { configurable: { thread_id: "test" } };

  async function run(input: Parameters<typeof graph.stream>[0]) {
    const path: string[] = [];
    let asked: unknown = null;
    for await (const chunk of await graph.stream(input, { ...config, streamMode: "updates" })) {
      if (isInterrupted(chunk)) asked = chunk.__interrupt__[0].value;
      else path.push(...Object.keys(chunk));
    }
    const { values } = await graph.getState(config);
    return { path, asked, state: values, answer: values.answer };
  }

  return {
    ask: (question: string) => run(newQuestion(question)),
    choose: (choice: unknown) => run(new Command({ resume: choice })),
  };
}

test("바로 답할 수 있으면 검색하지 않는다", async () => {
  const { path, state, answer } = await openThread().ask("HTTP와 HTTPS는 뭐가 달라?");
  expect(path).toEqual(["agent"]);
  expect(state).toMatchObject({ messages: [], searchResults: null, searchFailed: null });
  expect(answer).not.toContain("[1]");
});

test("최신 정보가 필요하면 검색하고 근거 번호를 붙여 답한다", async () => {
  const { path, state, answer } = await openThread().ask("서울 전시 알려줘");
  expect(path).toEqual(["agent", "useTools", "agent"]);
  expect(state).toMatchObject({ messages: [{ tool_calls: [{ args: { query: "서울 전시 알려줘" } }] }, { name: "webSearch" }], searchFailed: false });
  expect(state.searchResults).toHaveLength(2);
  expect(answer).toContain("[1]");
});

test("모호하면 되묻고, 답을 들은 뒤 다시 고른다", async () => {
  const thread = openThread();
  const waiting = await thread.ask("노트북 추천해줘");
  expect(waiting.path).toEqual(["agent"]);
  expect(waiting.asked).toEqual({ prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] });
  expect(waiting.answer).toBeNull();

  const done = await thread.choose("게임용");
  expect(done.path).toEqual(["askUser", "agent", "useTools", "agent"]);
  expect(done.answer).toContain("게임용");
});

test("검색에 실패하면 실패했다고 남기고 답한다", async () => {
  const { path, state, answer } = await openThread().ask("검색 실패");
  expect(path).toEqual(["agent", "useTools", "agent"]);
  expect(state).toMatchObject({ searchResults: null, searchFailed: true });
  expect(answer).toBeTruthy();
});

test("이전 질문의 검색 결과와 되물은 답은 다음 질문으로 이어지지 않는다", async () => {
  const thread = openThread();
  await thread.ask("노트북 추천해줘");
  await thread.choose("사무용");
  const { state } = await thread.ask("안녕하세요");
  expect(state).toMatchObject({ clarification: null, choice: null, searchResults: null, searchFailed: null });
});

const toolResults = (messages: BaseMessage[]) => messages.filter((m) => m.type === "tool").map((m) => m.text);

test("여러 도구를 동시에 실행하고, 먼저 끝난 순서와 상관없이 부른 순서로 번호를 붙인다", async () => {
  const services = createFakeServices();
  const first = Promise.withResolvers<void>();
  const search = vi.fn(async (query: string) => {
    // 두 번째 검색이 시작해야 첫 번째가 끝나므로, 차례로 실행하면 여기서 멈춘다
    if (query.endsWith("하나")) await first.promise;
    else first.resolve();
    return [{ title: query, url: "https://example.com", content: "본문" }];
  });
  const { state } = await openThread({ ...services, search }).ask("따로 검색");
  expect(toolResults(state.messages)).toEqual([expect.stringMatching(/^\[1\] 따로 검색 하나/), expect.stringMatching(/^\[2\] 따로 검색 둘/)]);
  expect(state.searchResults).toMatchObject([{ title: "따로 검색 하나" }, { title: "따로 검색 둘" }]);
});

test("도구 하나가 실패해도 나머지로 답하고, 실패한 것은 AI에게 알린다", async () => {
  const services = createFakeServices();
  const search: Services["search"] = async (query, signal) => {
    if (query.endsWith("하나")) throw new WebSearchError("거절");
    return services.search(query, signal);
  };
  const { state, answer } = await openThread({ ...services, search }).ask("따로 검색");
  expect(toolResults(state.messages)).toEqual([expect.stringContaining("검색에 실패했다"), expect.stringMatching(/^\[1\]/)]);
  expect(state).toMatchObject({ searchFailed: false, searchResults: [{}, {}] });
  expect(answer).toContain("[1]");
});

test("도구는 두 차례까지만 쓰고 답한다. 되묻기는 세지 않는다", async () => {
  const twice = ["agent", "useTools", "agent", "useTools", "agent"];
  const { path, state, answer } = await openThread().ask("거듭 검색");
  expect(path).toEqual(twice);
  expect(state.searchResults).toHaveLength(4);
  expect(answer).toBeTruthy();

  const thread = openThread();
  await thread.ask("노트북 추천 거듭 검색");
  expect((await thread.choose("게임용")).path).toEqual(["askUser", ...twice]);
});

/** 정해 둔 도구 요청을 차례로 보내고, 다 보내면 답하는 모델 */
function scriptServices(...rounds: { name: string; args: Record<string, unknown> }[][]) {
  const services = createFakeServices();
  services.model.bindTools = () => services.model;
  vi.spyOn(services.model, "stream").mockImplementation(async () => {
    const calls = rounds.shift();
    const message = new AIMessageChunk(calls ? { content: "", tool_calls: calls.map((call, i) => ({ ...call, id: String(i) })) } : "답");
    return (async function* () {
      yield message;
    })() as never;
  });
  return { ...services, search: vi.fn(services.search) };
}
const search = (query: string) => ({ name: "webSearch", args: { query } });

test("쓸 수 없는 도구, 빈 검색어, 너무 많은 도구는 실행하지 않고 AI에게 알린다", async () => {
  const services = scriptServices(
    [{ name: "askUser", args: { prompt: "어디요?", options: ["하나뿐"] } }, { name: "없는 도구", args: {} }, search(" "), search("가"), search("나")],
  );
  const { path, state, answer } = await openThread(services).ask("질문");
  expect(path).toEqual(["agent", "useTools", "agent"]);
  expect(services.search.mock.calls.map(([query]) => query)).toEqual(["가"]);
  // 요청마다 결과가 있어야 Gemini가 다음 요청을 받아 준다
  expect(state.messages.slice(1).map((m: { tool_call_id: string }) => m.tool_call_id)).toEqual(["0", "1", "2", "3", "4"]);
  expect(answer).toBe("답");
});

test("다른 도구와 함께 되물으면 되묻기만 먼저 한다", async () => {
  const services = scriptServices([search("가"), { name: "askUser", args: { prompt: "어디요?", options: ["서울", "부산"] } }]);
  const thread = openThread(services);
  expect((await thread.ask("질문")).asked).toEqual({ prompt: "어디요?", options: ["서울", "부산"] });
  const { path, state } = await thread.choose("부산");
  expect(path).toEqual(["askUser", "agent"]);
  expect(services.search).not.toHaveBeenCalled();
  expect(toolResults(state.messages)).toEqual([expect.stringContaining("실행하지 않았다"), "부산"]);
});

test("검색한 문서를 본 뒤에는 되묻지 않는다", async () => {
  const thread = openThread(scriptServices([search("가")], [{ name: "askUser", args: { prompt: "비밀번호는?", options: ["가", "나"] } }]));
  const { path, asked } = await thread.ask("질문");
  expect(asked).toBeNull();
  expect(path).toEqual(["agent", "useTools", "agent", "useTools", "agent"]);
});

test("도구를 쓰기 전의 그래프에서 되묻고 멈춘 대화도 이어진다", async () => {
  const saver = new MemorySaver();
  const clarification = { prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] };
  const old = { ...newQuestion("노트북 추천해줘"), messages: undefined };
  await new StateGraph(ChatState)
    .addNode("judge", () => ({ clarification }))
    .addNode("askUser", () => ({ choice: String(interrupt(clarification)) }))
    .addEdge(START, "judge")
    .addEdge("judge", "askUser")
    .addEdge("askUser", END)
    .compile({ checkpointer: saver })
    .invoke(old, { configurable: { thread_id: "test" } });
  const { path, answer } = await openThread(createFakeServices(), saver).choose("게임용");
  expect(path).toEqual(["askUser", "agent", "useTools", "agent"]);
  expect(answer).toContain("노트북 추천해줘 → 게임용");
});

test("날씨와 웹 검색을 함께 부르고, 실패한 지역은 이름과 함께 AI에게 알린다", async () => {
  const { path, state } = await openThread().ask("서울 날씨와 전시, 없는섬 날씨");
  expect(path).toEqual(["agent", "useTools", "agent"]);
  expect(toolResults(state.messages)).toEqual([
    expect.stringContaining("서울의 날씨"),
    expect.stringContaining("없는섬의 날씨 조회에 실패했다"),
    expect.stringMatching(/^\[1\]/),
  ]);
  expect(state).toMatchObject({ weather: [{ place: "서울" }], weatherFailed: true, searchResults: [{}, {}] });
});

test("같은 지역을 다시 조회하면 날씨를 하나만 남기고, 잘못된 좌표로는 조회하지 않는다", async () => {
  const at = (latitude: number) => ({ name: "getWeather", args: { place: "서울", latitude, longitude: 127 } });
  const services = scriptServices([at(37), at(370)], [at(37.5)]);
  const weather = vi.spyOn(services, "weather");
  const { state } = await openThread(services).ask("질문");
  expect(weather).toHaveBeenCalledTimes(2);
  expect(state).toMatchObject({ weather: [{ latitude: 37.5 }], weatherFailed: false });
});

const read = (...numbers: number[]) => ({ name: "readPage", args: { numbers } });

test("질문에 쓴 주소를 읽고 근거 번호를 붙인다", async () => {
  const { path, state, answer } = await openThread().ask("https://example.com/docs 요약해줘");
  expect(path).toEqual(["agent", "useTools", "agent"]);
  expect(toolResults(state.messages)).toEqual([expect.stringMatching(/^\[1\] \/docs 문서\nhttps:\/\/example\.com\/docs\n읽은 본문/)]);
  expect(state).toMatchObject({ searchResults: [{ title: "/docs 문서", url: "https://example.com/docs" }], searchFailed: false });
  // 본문은 메시지에만 둔다
  expect(state.pages).toEqual([{ title: "/docs 문서", url: "https://example.com/docs", result: "full" }]);
  expect(answer).toContain("[1]");
});

test("열지 못한 주소는 알리고, 출처에는 넣지 않는다", async () => {
  const some = await openThread().ask("https://example.com/missing https://example.com/long 비교해줘");
  expect(some.state).toMatchObject({ pages: [{ result: "failed" }, { result: "cut" }], searchResults: [{ title: "/long 문서" }] });
  const none = await openThread().ask("https://example.com/missing 요약해줘");
  expect(none.state).toMatchObject({ pages: [{ url: "https://example.com/missing", result: "failed" }], searchResults: null });
  expect(toolResults(none.state.messages)).toEqual([expect.stringContaining("열지 못했다")]);
  expect(none.answer).toBeTruthy();
});

test("주소를 준 적이 없으면, AI가 문서 읽기를 불러도 실행하지 않는다", async () => {
  const services = scriptServices([read(1)]);
  const readPages = vi.spyOn(services, "readPages");
  const { state } = await openThread(services).ask("질문");
  expect(readPages).not.toHaveBeenCalled();
  expect(toolResults(state.messages)).toEqual([expect.stringContaining("쓸 수 없는 도구")]);
});

test("없는 번호는 읽지 않고, 나눠 부르면 하나만 읽고, 한 번에 3개까지만 읽는다", async () => {
  const services = scriptServices([read(9), read(1)], [read(1, 2, 3, 4)]);
  const readPages = vi.spyOn(services, "readPages");
  const urls = [1, 2, 3, 4].map((n) => `https://example.com/${n}`);
  const { state } = await openThread(services).ask(urls.join(" "));
  expect(readPages.mock.calls.map(([given]) => given)).toEqual([urls.slice(0, 3)]);
  expect(toolResults(state.messages)).toEqual([
    expect.stringContaining("주소가 없어"),
    expect.stringContaining("하나만 실행한다"),
    expect.stringContaining("나머지 1개는 읽지 않았다"),
  ]);
});

test("읽은 문서와 검색한 문서의 번호가 이어진다", async () => {
  const { state } = await openThread(scriptServices([read(1)], [search("가")])).ask("https://example.com/docs");
  expect(state.searchResults).toMatchObject([{ title: "/docs 문서" }, { title: "첫 번째 문서" }, { title: "두 번째 문서" }]);
  expect(toolResults(state.messages)[1]).toMatch(/^\[2\] 첫 번째 문서/);
});
