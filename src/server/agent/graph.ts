import { type BaseCheckpointSaver, END, interrupt, START, StateGraph } from "@langchain/langgraph";
import { REFUND_WINDOW_DAYS } from "@/fixtures/policies";
import type { RefundApprovalRequest } from "@/shared/chat";
import { classifyIntent, findOrderId } from "./classify";
import { writeReply } from "./reply";
import { SupportState, type SupportStateType } from "./state";
import { getOrder, OrderNotFoundError, refundOrder, searchPolicy } from "./tools";

function requireOrder(state: SupportStateType) {
  if (!state.order) throw new Error("주문 정보가 없습니다.");
  return state.order;
}

function classify(state: SupportStateType) {
  return {
    intent: classifyIntent(state.question),
    orderId: findOrderId(state.question) ?? state.orderId ?? null,
  };
}

async function lookupOrder(state: SupportStateType) {
  try {
    return { order: await getOrder.invoke({ orderId: state.orderId! }) };
  } catch (error) {
    // 없는 주문은 안내하면 되지만, 그 밖의 에러는 숨기지 않는다
    if (error instanceof OrderNotFoundError) return { order: null };
    throw error;
  }
}

async function findPolicy(state: SupportStateType) {
  return { policies: await searchPolicy.invoke({ query: state.question }) };
}

function checkRefund(state: SupportStateType) {
  const { daysSinceDelivery } = requireOrder(state);
  if (daysSinceDelivery === null) {
    return { refundBlockedReason: "아직 배송 중이라 환불할 수 없어요. 상품을 받은 뒤 신청해 주세요." };
  }
  if (daysSinceDelivery > REFUND_WINDOW_DAYS) {
    return {
      refundBlockedReason: `배송이 끝난 지 ${daysSinceDelivery}일이 지나 환불할 수 없어요. 환불은 ${REFUND_WINDOW_DAYS}일 안에만 가능해요.`,
    };
  }
  return { refundBlockedReason: null };
}

/** 재개하면 이 노드가 처음부터 다시 실행된다. 그래서 환불 처리는 다른 노드에 둔다. */
function waitForApproval(state: SupportStateType) {
  const { id, product, amount } = requireOrder(state);
  const decision = interrupt<RefundApprovalRequest, unknown>({ type: "refund", orderId: id, product, amount });
  return { approved: decision === true };
}

async function processRefund(state: SupportStateType) {
  const { id, amount } = requireOrder(state);
  const { refunded } = await refundOrder.invoke({ orderId: id, amount });
  return { refunded };
}

function reply(state: SupportStateType) {
  return { answer: writeReply(state) };
}

function afterClassify({ intent, orderId }: SupportStateType) {
  if (intent === "policy") return "findPolicy";
  if ((intent === "order" || intent === "refund") && orderId) return "lookupOrder";
  return "reply";
}

export function buildSupportGraph(checkpointer: BaseCheckpointSaver) {
  return new StateGraph(SupportState)
    .addNode("classify", classify)
    .addNode("lookupOrder", lookupOrder)
    .addNode("findPolicy", findPolicy)
    .addNode("checkRefund", checkRefund)
    .addNode("waitForApproval", waitForApproval)
    .addNode("processRefund", processRefund)
    .addNode("reply", reply)
    .addEdge(START, "classify")
    .addConditionalEdges("classify", afterClassify, ["findPolicy", "lookupOrder", "reply"])
    .addConditionalEdges(
      "lookupOrder",
      ({ intent, order }) => (intent === "refund" && order ? "checkRefund" : "reply"),
      ["checkRefund", "reply"],
    )
    .addConditionalEdges(
      "checkRefund",
      ({ refundBlockedReason }) => (refundBlockedReason ? "reply" : "waitForApproval"),
      ["waitForApproval", "reply"],
    )
    .addConditionalEdges(
      "waitForApproval",
      ({ approved }) => (approved ? "processRefund" : "reply"),
      ["processRefund", "reply"],
    )
    .addEdge("processRefund", "reply")
    .addEdge("findPolicy", "reply")
    .addEdge("reply", END)
    .compile({ checkpointer });
}
