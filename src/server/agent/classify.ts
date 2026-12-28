export type Intent = "order" | "refund" | "policy" | "unknown";

/** "환불 규정 알려줘"가 환불 신청으로 분류되지 않도록 규정을 먼저 확인한다 */
const RULES: [Intent, string[]][] = [
  ["policy", ["규정", "정책", "기간", "며칠", "교환"]],
  ["refund", ["환불", "반품"]],
  ["order", ["주문", "배송", "조회", "어디"]],
];

export function classifyIntent(question: string): Intent {
  return RULES.find(([, words]) => words.some((w) => question.includes(w)))?.[0] ?? "unknown";
}

export function findOrderId(question: string): string | null {
  return question.match(/(?<!\d)\d{4}(?!\d)/)?.[0] ?? null;
}
