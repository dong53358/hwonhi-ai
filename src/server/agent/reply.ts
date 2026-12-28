import type { SupportStateType } from "./state";

/** 정해진 문장으로 답한다. 2단계에서 LLM으로 바꿀 부분이다. */
export function writeReply(state: SupportStateType): string {
  const { intent, orderId, order, policies, refundBlockedReason, approved, refunded } = state;

  if (intent === "policy") {
    return policies?.length
      ? policies.map((p) => p.content).join("\n")
      : "관련 규정을 찾지 못했어요. 환불이나 교환에 대해 물어봐 주세요.";
  }
  if (intent !== "order" && intent !== "refund") {
    return "배송 조회, 환불, 규정 안내를 도와드릴 수 있어요.";
  }
  if (!orderId) return "주문번호 4자리를 알려 주세요.";
  if (!order) return `주문 ${orderId}번을 찾을 수 없어요. 주문번호를 확인해 주세요.`;

  if (intent === "order") {
    return order.status === "shipping"
      ? `주문하신 ${order.product}은(는) 배송 중이에요. 현재 위치는 ${order.location}입니다.`
      : `주문하신 ${order.product}은(는) ${order.daysSinceDelivery}일 전에 배송이 끝났어요. 받은 곳은 ${order.location}입니다.`;
  }
  if (refundBlockedReason) return refundBlockedReason;
  if (approved === false) return "환불을 진행하지 않았어요.";
  if (refunded) return `${order.product} ${order.amount.toLocaleString("ko-KR")}원을 환불했어요.`;
  throw new Error("환불 결과가 없어 답변을 만들 수 없습니다.");
}
