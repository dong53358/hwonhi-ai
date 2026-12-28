import { Annotation } from "@langchain/langgraph";
import type { Clarification, Turn } from "@/shared/chat";
import type { SearchResult } from "./web-search";

/** 질문을 보고 고른 다음 할 일 */
export type Action = "search" | "clarify" | "answer";

export const ChatState = Annotation.Root({
  question: Annotation<string>(),
  action: Annotation<Action | null>(),
  /** 그렇게 고른 이유 */
  reason: Annotation<string | null>(),
  searchQuery: Annotation<string | null>(),
  clarification: Annotation<Clarification | null>(),
  /** 되물은 질문에 사용자가 한 답 */
  choice: Annotation<string | null>(),
  /** 검색하지 않았거나 실패했으면 null */
  searchResults: Annotation<SearchResult[] | null>(),
  searchFailed: Annotation<boolean | null>(),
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
    action: null,
    reason: null,
    searchQuery: null,
    clarification: null,
    choice: null,
    searchResults: null,
    searchFailed: null,
    answer: null,
    stopped: null,
  } satisfies Record<Exclude<keyof ChatStateType, "history">, unknown>;
}
