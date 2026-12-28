import { Command, isInterrupted, MemorySaver } from "@langchain/langgraph";
import { expect, test } from "vitest";
import { buildSupportGraph } from "./graph";
import { newQuestion } from "./state";

/** 대화방 하나를 만들고, 답변과 함께 거쳐 간 노드 순서를 돌려준다 */
function openThread() {
  const graph = buildSupportGraph(new MemorySaver());
  const config = { configurable: { thread_id: "test" } };

  async function run(input: Parameters<typeof graph.stream>[0]) {
    const path: string[] = [];
    let approval: unknown = null;
    for await (const chunk of await graph.stream(input, { ...config, streamMode: "updates" })) {
      if (isInterrupted(chunk)) approval = chunk.__interrupt__[0].value;
      else path.push(...Object.keys(chunk));
    }
    const { values } = await graph.getState(config);
    return { path, approval, state: values, answer: values.answer };
  }

  return {
    ask: (question: string) => run(newQuestion(question)),
    decide: (approved: unknown) => run(new Command({ resume: approved })),
  };
}

test("예시 1: 배송 중인 주문의 위치를 알려준다", async () => {
  const { path, answer } = await openThread().ask("주문 1001 어디쯤 왔어요?");
  expect(path).toEqual(["classify", "lookupOrder", "reply"]);
  expect(answer).toContain("대전 물류센터");
});

test("예시 2: 승인해야만 환불한다", async () => {
  const thread = openThread();

  const waiting = await thread.ask("주문 1002 환불해 주세요");
  expect(waiting.path).toEqual(["classify", "lookupOrder", "checkRefund"]);
  expect(waiting.approval).toEqual({ type: "refund", orderId: "1002", product: "운동화", amount: 89000 });
  expect(waiting.state.refunded).toBeNull();
  expect(waiting.answer).toBeNull();

  const done = await thread.decide(true);
  expect(done.path).toEqual(["waitForApproval", "processRefund", "reply"]);
  expect(done.answer).toBe("운동화 89,000원을 환불했어요.");
});

test("예시 3: 기간이 지난 주문은 승인을 묻지 않고 거절한다", async () => {
  const { path, approval, answer } = await openThread().ask("주문 1003 환불해 주세요");
  expect(path).toEqual(["classify", "lookupOrder", "checkRefund", "reply"]);
  expect(approval).toBeNull();
  expect(answer).toContain("30일이 지나 환불할 수 없어요");
});

test("예시 4: 없는 주문은 멈추지 않고 안내한다", async () => {
  const { path, answer } = await openThread().ask("주문 9999 조회해 주세요");
  expect(path).toEqual(["classify", "lookupOrder", "reply"]);
  expect(answer).toContain("9999번을 찾을 수 없어요");
});

test.each([false, "yes", {}])("승인 값이 %j이면 환불하지 않는다", async (decision) => {
  const thread = openThread();
  await thread.ask("주문 1002 환불해 주세요");
  const { path, answer } = await thread.decide(decision);
  expect(path).toEqual(["waitForApproval", "reply"]);
  expect(answer).toBe("환불을 진행하지 않았어요.");
});

test("배송 중인 주문은 환불하지 않는다", async () => {
  const { approval, answer } = await openThread().ask("주문 1001 환불해 주세요");
  expect(approval).toBeNull();
  expect(answer).toContain("아직 배송 중");
});

test("같은 대화방에서는 주문번호를 기억한다", async () => {
  const thread = openThread();
  await thread.ask("주문 1002 어디쯤 왔어요?");
  const { approval } = await thread.ask("환불해 주세요");
  expect(approval).toMatchObject({ orderId: "1002" });
});

test("이전 환불의 승인은 다음 환불로 이어지지 않는다", async () => {
  const thread = openThread();
  await thread.ask("주문 1002 환불해 주세요");
  await thread.decide(true);
  const again = await thread.ask("주문 1002 환불해 주세요");
  expect(again.approval).not.toBeNull();
  expect(again.state.approved).toBeNull();
  expect(again.state.refunded).toBeNull();
});

test("주문번호가 없으면 물어본다", async () => {
  const { path, answer } = await openThread().ask("환불해 주세요");
  expect(path).toEqual(["classify", "reply"]);
  expect(answer).toContain("주문번호");
});

test("규정 질문은 환불 신청으로 처리하지 않는다", async () => {
  const { path, answer } = await openThread().ask("환불 규정 알려주세요");
  expect(path).toEqual(["classify", "findPolicy", "reply"]);
  expect(answer).toContain("7일 안에 환불");
});

test("모르는 질문에는 할 수 있는 일을 안내한다", async () => {
  const { path, answer } = await openThread().ask("안녕하세요");
  expect(path).toEqual(["classify", "reply"]);
  expect(answer).toContain("도와드릴 수 있어요");
});
