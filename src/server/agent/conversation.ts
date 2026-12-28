import type { Order } from "@/fixtures/orders";
import type { RefundApprovalRequest, Turn } from "@/shared/chat";
import type { SupportStateType } from "./state";

export function refundRequest({ id, product, amount }: Order): RefundApprovalRequest {
  return { type: "refund", orderId: id, product, amount };
}

/**
 * 상태에서 지금까지의 대화를 읽는다. 마지막 질문의 승인과 답변은 상태의 다른 값에 있어 여기서 채운다.
 * 답변도 승인 대기도 아닌 마지막 질문은 실패한 것이므로 뺀다.
 */
export function readTurns({ history = [], order, approved, answer }: Partial<SupportStateType>, waiting: boolean): Turn[] {
  const current = history.at(-1);
  if (!current) return [];
  const past = history.slice(0, -1);
  if (!answer && !waiting) return past;
  // 승인을 묻고 나면 approved가 채워진다
  const asked = waiting || typeof approved === "boolean";
  return [
    ...past,
    { ...current, approval: asked && order ? refundRequest(order) : null, approved: approved ?? null, answer: answer ?? null },
  ];
}
