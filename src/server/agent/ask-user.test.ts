import { AIMessage } from "@langchain/core/messages";
import { expect, test } from "vitest";
import { answerAskUser, readClarification } from "./ask-user";

const ask = (args: Record<string, unknown>) => ({ id: "1", name: "askUser", args });
const clarification = { prompt: "어느 쪽인가요?", options: ["가", " 나 ", "가"] };

test("되물을 보기는 다듬고 겹치는 것을 뺀다", () => {
  expect(readClarification([ask(clarification)])).toEqual({ prompt: "어느 쪽인가요?", options: ["가", "나"] });
});

test.each([{ options: ["하나"] }, { prompt: " " }, { options: "가" }])("고를 수 없는 되묻기는 보여주지 않는다 (%j)", (patch) => {
  expect(readClarification([ask({ ...clarification, ...patch })])).toBeNull();
});

test("되묻지 않았으면 null이다", () => {
  expect(readClarification([{ id: "1", name: "webSearch", args: { query: "가" } }])).toBeNull();
});

test("함께 부른 도구에도 빠짐없이 결과를 주고, 다시 고르면 앞의 답을 바꾼다", () => {
  const asked = new AIMessage({ content: "", tool_calls: [ask(clarification), { id: "2", name: "webSearch", args: { query: "가" } }] });
  const first = answerAskUser([asked], "가");
  expect(first).toMatchObject([asked, { tool_call_id: "1", content: "가" }, { tool_call_id: "2", content: expect.stringContaining("실행하지 않았다") }]);
  expect(answerAskUser([...first, new AIMessage("그 뒤의 일")], "나")).toMatchObject([asked, { content: "나" }, { tool_call_id: "2" }]);
});
