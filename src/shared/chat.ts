/** 질문이 모호할 때 멈추고 사용자에게 되묻는 값 */
export type Clarification = {
  prompt: string;
  /** 눌러서 고를 수 있는 보기. 사용자는 보기 대신 직접 써도 된다. */
  options: string[];
};

/** 답변에 쓴 웹 문서. 순서가 답변 속 [1], [2] 번호와 같다. */
export type Source = { title: string; url: string };

/** 날씨 도구가 받은 한 지역의 날씨. 기온은 섭씨다. */
export type Weather = {
  place: string;
  latitude: number;
  longitude: number;
  /** time은 그 지역의 시각이다 */
  current: { time: string; condition: string; temperature: number; feelsLike: number };
  /** 그 지역의 오늘부터 7일. rainChance는 비나 눈이 올 확률(%)이다. */
  days: { date: string; condition: string; min: number; max: number; rainChance: number | null }[];
};

/** 사용자가 준 주소를 열어 본 결과. cut은 길어서 앞부분만 읽은 것이다. */
export type Page = { title: string; url: string; result: "full" | "cut" | "failed" };

/** 답변이 무엇을 근거로 나왔는지 */
export type Grounds = {
  /** 웹에서 찾거나 읽은 문서. 없으면 null */
  sources: Source[] | null;
  /** 검색이 필요했지만 실패해서 AI가 알고 있는 내용으로 답했는지 */
  searchFailed: boolean;
  /** 조회한 날씨. 조회하지 않았거나 모두 실패했으면 null이고, 날씨 도구가 생기기 전의 대화에는 없다. */
  weather?: Weather[] | null;
  /** 날씨를 확인하지 못한 지역이 있는지 */
  weatherFailed?: boolean;
  /** 열어 본 주소. 열어 보지 않았으면 null이고, 문서 읽기 도구가 생기기 전의 대화에는 없다. */
  pages?: Page[] | null;
};

type ResultBase = {
  traceId: string;
  /** 이 답변까지의 대화 상태. 다음 질문을 고칠 때 여기로 돌아온다. */
  checkpointId: string;
};

export type ChatResult =
  | (ResultBase & Grounds & { status: "success"; answer: string })
  /** 사용자가 중단했다. answer는 그때까지 쓴 답변이고, 쓰기 전이면 빈 문자열이다. */
  | (ResultBase & Grounds & { status: "canceled"; answer: string })
  | (ResultBase & { status: "waiting"; clarification: Clarification });

/** 질문을 고쳐 다시 보낼 때 돌아갈 시점. checkpointId가 null이면 대화의 맨 처음이다. */
export type Rewind = { checkpointId: string | null };

/** 질문 하나와 그 결과. 새로고침한 화면이 대화를 다시 그릴 때 쓴다. */
export type Turn = Grounds & {
  question: string;
  /** 질문한 사람의 이름표. 닉네임이 생기기 전에 시작한 대화에는 없다. */
  nickname?: string | null;
  traceId: string;
  /** 이 질문을 하기 직전의 대화 상태. 대화의 첫 질문이면 null */
  before: string | null;
  /** 되물은 내용. 되묻지 않았으면 null */
  clarification: Clarification | null;
  /** 되물은 질문에 사용자가 한 답 */
  choice: string | null;
  /** 사용자의 답을 기다리고 있으면 null */
  answer: string | null;
  /** 사용자가 중단해 answer가 쓰다 만 글인지. 중단 기능이 생기기 전의 대화에는 없다. */
  stopped?: boolean;
  /** 답변을 만들지 못했는지. 다음 질문은 이 질문을 빼고 이어진다. */
  failed?: boolean;
};

/** 지난 대화 목록의 한 줄 */
export type PastThread = {
  id: string;
  /** 대화의 첫 질문 */
  title: string;
  /** 마지막으로 질문한 시각(ms) */
  askedAt: number;
  /** 되물은 질문이 답을 기다리는지 */
  waiting: boolean;
};

/** 채팅에 보여주는 실행 단계 하나. 관리자 화면의 단계와 같은 기록에서 만든다. */
export type Step = {
  id: string;
  /** node 안에서 tool과 llm이 실행된다 */
  kind: "node" | "tool" | "llm";
  name: string;
  status: "running" | "waiting" | "success" | "error" | "canceled";
  /** 이 단계가 실제로 한 일. 검색어, 고른 이유, 모델 이름처럼 값이 있는 것만 넣는다. */
  detail: string | null;
  /** 웹 검색이 찾은 문서 */
  sources: Source[] | null;
  /** 날씨 조회가 받은 날씨 */
  weather?: Weather | null;
  /** 문서 읽기가 열어 본 주소 */
  pages?: Page[] | null;
  startedAt: number;
  endedAt: number | null;
};

/**
 * 서버가 답변하는 동안 한 줄에 하나씩 보내는 JSON. 마지막은 result나 error다.
 * 같은 id의 step은 새 값으로 바꾸고, text는 앞의 글에 이어 붙인다. 다 쓴 답변은 result에 다시 온다.
 */
export type ChatEvent =
  | { type: "step"; step: Step }
  | { type: "text"; text: string }
  | { type: "result"; result: ChatResult }
  | { type: "error"; error: string };

/** 답변하는 동안 일어나는 일을 받는다 */
export type ChatListeners = {
  /** 단계가 시작하거나 끝날 때마다 */
  onStep?: (step: Step) => void;
  /** 답변 글자가 새로 올 때마다 */
  onText?: (text: string) => void;
};

export type Conversation = {
  turns: Turn[];
  /** traceId별 실행 단계. 추적 저장이 실패했으면 없다. */
  steps: Record<string, Step[]>;
  /** 다음 질문이 이어질 대화 상태. 아직 대화가 없으면 null */
  checkpointId: string | null;
};

export type ChatError = { error: string };

/** 한 방문자가 오늘 질문한 횟수 */
export type QuestionUsage = {
  used: number;
  limit: number;
  /** 사이트 전체의 하루 한도가 찼는지. 내 횟수가 남아도 질문할 수 없다. */
  totalFull: boolean;
  /** 질문을 받을 수 없는 지역에서 접속했는지 */
  regionBlocked: boolean;
};

/** 질문을 받을 수 없는 지역에서 화면과 서버가 함께 쓰는 안내 */
export const REGION_BLOCKED = "유럽경제지역·영국·스위스에서는 무료 AI의 약관 때문에 질문할 수 없어요.";

/** 한 방문자가 하루에 할 수 있는 질문 */
export const MAX_DAILY_QUESTIONS = 5;

export const MAX_QUESTION_LENGTH = 500;
export const MAX_NICKNAME_LENGTH = 20;
