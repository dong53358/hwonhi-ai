/** 승인 대기로 멈출 때 화면에 전달하는 값 */
export type RefundApprovalRequest = {
  type: "refund";
  orderId: string;
  product: string;
  amount: number;
};

type ResultBase = {
  traceId: string;
  /** 이 답변까지의 대화 상태. 다음 질문을 고칠 때 여기로 돌아온다. */
  checkpointId: string;
};

export type ChatResult =
  | (ResultBase & { status: "success"; answer: string })
  | (ResultBase & { status: "waiting"; approval: RefundApprovalRequest });

/** 질문을 고쳐 다시 보낼 때 돌아갈 시점. checkpointId가 null이면 대화의 맨 처음이다. */
export type Rewind = { checkpointId: string | null };

export type ChatError = { error: string };

export const MAX_QUESTION_LENGTH = 500;
