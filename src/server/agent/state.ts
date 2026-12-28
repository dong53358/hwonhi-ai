import { Annotation } from "@langchain/langgraph";
import type { Order } from "@/fixtures/orders";
import type { Policy } from "@/fixtures/policies";
import type { Turn } from "@/shared/chat";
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
  /**
   * 이 대화의 질문들. 체크포인트와 함께 되돌아가므로 질문을 고치면 뒤의 대화도 저절로 빠진다.
   * 마지막은 지금 질문이고, 그 승인과 답변은 위의 값에 있다. 읽을 때는 readTurns를 쓴다.
   */
  history: Annotation<Turn[]>({ reducer: (_, next) => next, default: () => [] }),
});

export type SupportStateType = typeof SupportState.State;

/** 이전 질문의 승인이나 답변이 남지 않게 비운다. orderId와 history는 이어져야 하므로 넣지 않는다. */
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
  return { ...newQuestion(question), orderId: null, history: [] } satisfies Record<keyof SupportStateType, unknown>;
}
