export const REFUND_WINDOW_DAYS = 7;

export type Policy = { title: string; content: string; keywords: string[] };

export const POLICIES: Policy[] = [
  {
    title: "환불 규정",
    content: `배송이 끝난 뒤 ${REFUND_WINDOW_DAYS}일 안에 환불을 신청할 수 있어요.`,
    keywords: ["환불", "반품"],
  },
  {
    title: "교환 규정",
    content: `배송이 끝난 뒤 ${REFUND_WINDOW_DAYS}일 안에 한 번 교환할 수 있어요.`,
    keywords: ["교환"],
  },
];
