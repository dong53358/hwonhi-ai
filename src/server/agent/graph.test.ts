import { Command, isInterrupted, MemorySaver } from "@langchain/langgraph";
import { expect, test } from "vitest";
import { createFakeServices } from "./fake-services";
import { buildChatGraph } from "./graph";
import { newQuestion } from "./state";

/** 대화방 하나를 만들고, 답변과 함께 거쳐 간 노드 순서를 돌려준다 */
function openThread() {
  const graph = buildChatGraph(new MemorySaver(), createFakeServices());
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
  expect(path).toEqual(["judge", "reply"]);
  expect(state).toMatchObject({ action: "answer", searchResults: null, searchFailed: null });
  expect(answer).not.toContain("[1]");
});

test("최신 정보가 필요하면 검색하고 근거 번호를 붙여 답한다", async () => {
  const { path, state, answer } = await openThread().ask("서울 전시 알려줘");
  expect(path).toEqual(["judge", "searchWeb", "reply"]);
  expect(state).toMatchObject({ searchQuery: "서울 전시 알려줘", searchFailed: false });
  expect(state.searchResults).toHaveLength(2);
  expect(answer).toContain("[1]");
});

test("모호하면 되묻고, 답을 들은 뒤 다시 판단한다", async () => {
  const thread = openThread();
  const waiting = await thread.ask("노트북 추천해줘");
  expect(waiting.path).toEqual(["judge"]);
  expect(waiting.asked).toEqual({ prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] });
  expect(waiting.answer).toBeNull();

  const done = await thread.choose("게임용");
  expect(done.path).toEqual(["askUser", "judge", "searchWeb", "reply"]);
  expect(done.answer).toContain("게임용");
});

test("검색에 실패하면 실패했다고 남기고 답한다", async () => {
  const { path, state, answer } = await openThread().ask("검색 실패");
  expect(path).toEqual(["judge", "searchWeb", "reply"]);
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
