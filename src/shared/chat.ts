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

/** 질문 하나와 그 결과. 새로고침한 화면이 대화를 다시 그릴 때 쓴다. */
export type Turn = {
  question: string;
  /** 질문한 사람의 이름표. 닉네임이 생기기 전에 시작한 대화에는 없다. */
  nickname?: string | null;
  traceId: string;
  /** 이 질문을 하기 직전의 대화 상태. 대화의 첫 질문이면 null */
  before: string | null;
  /** 승인을 물었던 환불. 묻지 않았으면 null */
  approval: RefundApprovalRequest | null;
  approved: boolean | null;
  /** 승인을 기다리고 있으면 null */
  answer: string | null;
};

export type Conversation = {
  turns: Turn[];
  /** 다음 질문이 이어질 대화 상태. 아직 대화가 없으면 null */
  checkpointId: string | null;
};

export type ChatError = { error: string };

export const MAX_QUESTION_LENGTH = 500;
export const MAX_NICKNAME_LENGTH = 20;
