/** 그래프의 노드와 도구. 화면에는 우리말을 크게, 코드 이름을 옆에 작게 쓴다. */
const STEP_LABELS: Record<string, string> = {
  agent: "판단과 답변",
  askUser: "되묻기",
  useTools: "도구 실행",
  webSearch: "웹 검색",
  getWeather: "날씨 조회",
  readPage: "문서 읽기",
  callModel: "AI 호출",
  // 도구를 쓰기 전의 기록에 남아 있다
  judge: "질문 판단",
  searchWeb: "웹 검색",
  reply: "답변 작성",
};

/** 상태, 도구 인자, 되물은 내용, AI의 답에 들어 있는 값 */
const FIELD_LABELS: Record<string, string> = {
  question: "질문",
  messages: "도구 요청과 결과",
  clarification: "되물은 내용",
  choice: "사용자의 답",
  searchResults: "검색 결과",
  searchFailed: "검색 실패 여부",
  weather: "날씨",
  weatherFailed: "날씨 조회 실패 여부",
  pages: "열어 본 주소",
  answer: "답변",
  stopped: "중단 여부",
  history: "대화 기록",
  query: "검색어",
  place: "지역",
  latitude: "위도",
  longitude: "경도",
  current: "현재 날씨",
  days: "7일 예보",
  numbers: "고른 번호",
  urls: "주소",
  prompt: "되물은 질문",
  options: "보기",
  text: "AI가 쓴 글",
  toolCalls: "부른 도구",
  // 도구를 쓰기 전의 기록에 남아 있다
  action: "고른 할 일",
  reason: "고른 이유",
  searchQuery: "검색어",
};

/** 용어표에 없으면 null. 화면에서는 코드 이름만 보여준다. */
export const stepLabel = (name: string): string | null => (Object.hasOwn(STEP_LABELS, name) ? STEP_LABELS[name] : null);
export const fieldLabel = (key: string): string | null => (Object.hasOwn(FIELD_LABELS, key) ? FIELD_LABELS[key] : null);

export const TERMS = [
  { term: "실행 기록", original: "Trace", meaning: "질문 하나가 답변이 될 때까지의 전체 과정" },
  { term: "단계", original: "Span", meaning: "그 과정에서 일어난 작업 하나" },
  { term: "처리 단계", original: "Node", meaning: "LangGraph에서 맡은 일을 하는 칸" },
  { term: "도구", original: "Tool", meaning: "웹 검색처럼 처리 단계가 불러 쓰는 기능" },
  { term: "갈림길", original: "Conditional edge", meaning: "값을 보고 다음에 갈 처리 단계를 고르는 곳" },
  { term: "공유 메모", original: "State", meaning: "처리 단계끼리 주고받는 값" },
  { term: "응답 대기", original: "Interrupt", meaning: "사용자의 답을 기다리며 멈춘 상태" },
  { term: "토큰", original: "Token", meaning: "AI가 글을 읽고 쓰는 단위. 많을수록 사용 한도가 빨리 줄어든다" },
];
