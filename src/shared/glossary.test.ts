import { MemorySaver } from "@langchain/langgraph";
import { expect, test } from "vitest";
import { createFakeServices } from "@/server/agent/fake-services";
import { buildChatGraph } from "@/server/agent/graph";
import { ChatState } from "@/server/agent/state";
import { askUserTool } from "@/server/agent/ask-user";
import { createGetWeather } from "@/server/agent/weather";
import { readPageTool } from "@/server/agent/read-page";
import { createWebSearch } from "@/server/agent/web-search";
import { fieldLabel, stepLabel } from "./glossary";

// 그래프에 노드나 값을 추가하고 용어표를 빠뜨리면 여기서 알 수 있다
test("모든 노드, 도구, 공유 메모 값에 우리말 이름이 있다", () => {
  const services = createFakeServices();
  const nodes = Object.keys(buildChatGraph(new MemorySaver(), services).nodes).filter((name) => !name.startsWith("__"));
  expect(nodes.length).toBeGreaterThan(0);
  expect([...nodes, createWebSearch(services.search).name, createGetWeather(services.weather).name, askUserTool.name, readPageTool.name, "callModel"].filter((name) => !stepLabel(name))).toEqual([]);
  expect(Object.keys(ChatState.spec).filter((key) => !fieldLabel(key))).toEqual([]);
});

test("모르는 이름은 null이다", () => {
  expect(stepLabel("newNode")).toBeNull();
  expect(stepLabel("constructor")).toBeNull();
});
