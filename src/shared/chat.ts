/** 승인 대기로 멈출 때 화면에 전달하는 값 */
export type RefundApprovalRequest = {
  type: "refund";
  orderId: string;
  product: string;
  amount: number;
};

export type ChatResult =
  | { status: "success"; traceId: string; answer: string }
  | { status: "waiting"; traceId: string; approval: RefundApprovalRequest };

export type ChatError = { error: string };

export const MAX_QUESTION_LENGTH = 500;
