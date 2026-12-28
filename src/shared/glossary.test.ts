import { MemorySaver } from "@langchain/langgraph";
import { expect, test } from "vitest";
import { buildSupportGraph } from "@/server/agent/graph";
import { SupportState } from "@/server/agent/state";
import * as tools from "@/server/agent/tools";
import { fieldLabel, stepLabel } from "./glossary";

// 그래프에 노드나 값을 추가하고 용어표를 빠뜨리면 여기서 알 수 있다
test("모든 노드, 도구, 공유 메모 값에 우리말 이름이 있다", () => {
  const nodes = Object.keys(buildSupportGraph(new MemorySaver()).nodes).filter((name) => !name.startsWith("__"));
  const toolNames = [tools.getOrder, tools.searchPolicy, tools.refundOrder].map((t) => t.name);
  expect(nodes.length).toBeGreaterThan(0);
  expect([...nodes, ...toolNames].filter((name) => !stepLabel(name))).toEqual([]);
  expect(Object.keys(SupportState.spec).filter((key) => !fieldLabel(key))).toEqual([]);
});

test("모르는 이름은 null이다", () => {
  expect(stepLabel("newNode")).toBeNull();
  expect(stepLabel("constructor")).toBeNull();
});
