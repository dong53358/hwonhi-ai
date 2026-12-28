/** 그래프의 노드와 도구. 화면에는 우리말을 크게, 코드 이름을 옆에 작게 쓴다. */
const STEP_LABELS: Record<string, string> = {
  classify: "질문 분류",
  lookupOrder: "주문 조회",
  findPolicy: "규정 검색",
  checkRefund: "환불 조건 확인",
  waitForApproval: "승인 받기",
  processRefund: "환불 처리",
  reply: "답변 작성",
  getOrder: "주문 찾기",
  searchPolicy: "규정 찾기",
  refundOrder: "환불 실행",
};

/** 상태, 도구 인자, 승인 요청에 들어 있는 값 */
const FIELD_LABELS: Record<string, string> = {
  question: "질문",
  intent: "질문 종류",
  orderId: "주문번호",
  order: "주문 정보",
  policies: "찾은 규정",
  refundBlockedReason: "환불할 수 없는 이유",
  approved: "승인 여부",
  refunded: "환불 여부",
  answer: "답변",
  history: "대화 기록",
  product: "상품",
  amount: "금액",
  location: "위치",
  status: "배송 상태",
  daysSinceDelivery: "배송 뒤 지난 날",
  query: "검색어",
};

/** 용어표에 없으면 null. 화면에서는 코드 이름만 보여준다. */
export const stepLabel = (name: string): string | null => (Object.hasOwn(STEP_LABELS, name) ? STEP_LABELS[name] : null);
export const fieldLabel = (key: string): string | null => (Object.hasOwn(FIELD_LABELS, key) ? FIELD_LABELS[key] : null);

export const TERMS = [
  { term: "실행 기록", original: "Trace", meaning: "질문 하나가 답변이 될 때까지의 전체 과정" },
  { term: "단계", original: "Span", meaning: "그 과정에서 일어난 작업 하나" },
  { term: "처리 단계", original: "Node", meaning: "LangGraph에서 맡은 일을 하는 칸" },
  { term: "도구", original: "Tool", meaning: "주문 조회처럼 처리 단계가 불러 쓰는 기능" },
  { term: "갈림길", original: "Conditional edge", meaning: "값을 보고 다음에 갈 처리 단계를 고르는 곳" },
  { term: "공유 메모", original: "State", meaning: "처리 단계끼리 주고받는 값" },
  { term: "승인 대기", original: "Interrupt", meaning: "사람의 결정을 기다리며 멈춘 상태" },
];
