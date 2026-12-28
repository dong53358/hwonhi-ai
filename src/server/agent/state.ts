import { Annotation } from "@langchain/langgraph";
import type { Order } from "@/fixtures/orders";
import type { Policy } from "@/fixtures/policies";
import type { Intent } from "./classify";

export const SupportState = Annotation.Root({
  question: Annotation<string>(),
  intent: Annotation<Intent | null>(),
  /** 같은 대화방에서는 다음 질문까지 기억한다 */
  orderId: Annotation<string | null>(),
  order: Annotation<Order | null>(),
  policies: Annotation<Pick<Policy, "title" | "content">[] | null>(),
  /** 환불할 수 없는 이유. 가능하면 null */
  refundBlockedReason: Annotation<string | null>(),
  approved: Annotation<boolean | null>(),
  refunded: Annotation<boolean | null>(),
  answer: Annotation<string | null>(),
});

export type SupportStateType = typeof SupportState.State;

/** 이전 질문의 승인이나 답변이 남지 않게 비운다. orderId는 기억해야 하므로 넣지 않는다. */
export function newQuestion(question: string) {
  return {
    question,
    intent: null,
    order: null,
    policies: null,
    refundBlockedReason: null,
    approved: null,
    refunded: null,
    answer: null,
  };
}

/** 대화의 첫 질문을 고쳐 다시 보낼 때 쓴다. 기억하던 값까지 모두 비운다. */
export function newConversation(question: string) {
  // 상태에 값을 추가하고 여기서 빠뜨리면 타입 에러가 난다
  return { ...newQuestion(question), orderId: null } satisfies Record<keyof SupportStateType, unknown>;
}
