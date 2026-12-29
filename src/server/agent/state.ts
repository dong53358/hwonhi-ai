import type { BaseMessage } from "@langchain/core/messages";
import { Annotation } from "@langchain/langgraph";
import type { Clarification, Page, Source, Turn, Weather } from "@/shared/chat";

export const ChatState = Annotation.Root({
  question: Annotation<string>(),
  /**
   * 이번 질문에서 AI가 부른 도구와 그 결과. AI의 메시지에는 Gemini가 다시 확인하는 서명이 들어 있어 고치지 않고 돌려준다.
   * 도구를 쓰기 전에 시작한 대화에는 없다. 읽을 때는 readRounds를 쓴다.
   */
  messages: Annotation<BaseMessage[] | undefined>(),
  clarification: Annotation<Clarification | null>(),
  /** 되물은 질문에 사용자가 한 답 */
  choice: Annotation<string | null>(),
  /** 검색으로 찾거나 주소를 열어 읽은 문서. 순서가 답변 속 [1], [2] 번호와 같다. 하나도 없으면 null */
  searchResults: Annotation<Source[] | null>(),
  /** 검색이 실패했고, 근거로 쓸 다른 문서도 없는지 */
  searchFailed: Annotation<boolean | null>(),
  /** 조회한 지역별 날씨. 조회하지 않았거나 모두 실패했으면 null */
  weather: Annotation<Weather[] | null | undefined>(),
  /** 날씨를 확인하지 못한 지역이 있는지 */
  weatherFailed: Annotation<boolean | null | undefined>(),
  /** 사용자가 준 주소를 열어 본 결과. 본문은 messages에만 둔다. 열어 보지 않았으면 null */
  pages: Annotation<Page[] | null | undefined>(),
  answer: Annotation<string | null>(),
  /** 사용자가 중단해 answer가 쓰다 만 글인지 */
  stopped: Annotation<boolean | null>(),
  /**
   * 이 대화의 질문들. 체크포인트와 함께 되돌아가므로 질문을 고치면 뒤의 대화도 저절로 빠진다.
   * 마지막은 지금 질문이고, 그 답변과 근거는 위의 값에 있다. 읽을 때는 readTurns를 쓴다.
   */
  history: Annotation<Turn[]>({ reducer: (_, next) => next, default: () => [] }),
});

export type ChatStateType = typeof ChatState.State;

/** 이전 질문의 값이 남지 않게 비운다. history는 이어져야 하므로 넣지 않는다. */
export function newQuestion(question: string) {
  // 상태에 값을 추가하고 여기서 빠뜨리면 타입 에러가 난다
  return {
    question,
    messages: [],
    clarification: null,
    choice: null,
    searchResults: null,
    searchFailed: null,
    weather: null,
    weatherFailed: null,
    pages: null,
    answer: null,
    stopped: null,
  } satisfies Record<Exclude<keyof ChatStateType, "history">, unknown>;
}
