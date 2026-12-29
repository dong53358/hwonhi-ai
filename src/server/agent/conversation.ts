import type { Grounds, Turn } from "@/shared/chat";
import type { ChatStateType } from "./state";

/** 도구를 쓰기 전에 시작한 대화의 상태에는 본문도 있어 제목과 주소만 남긴다 */
export function readGrounds({ searchResults, searchFailed, weather, weatherFailed, pages }: Partial<ChatStateType>): Grounds {
  return {
    sources: searchResults?.map(({ title, url }) => ({ title, url })) ?? null,
    searchFailed: searchFailed ?? false,
    weather: weather ?? null,
    weatherFailed: weatherFailed ?? false,
    pages: pages ?? null,
  };
}

export function newTurn(asked: Pick<Turn, "question" | "nickname" | "traceId" | "before">): Turn {
  return { ...asked, ...readGrounds({}), clarification: null, choice: null, answer: null, stopped: false };
}

/**
 * 상태에서 지금까지의 대화를 읽는다. 마지막 질문의 답변과 근거는 상태의 다른 값에 있어 여기서 채운다.
 * 답변도 없고 기다리지도 않는 마지막 질문은 실패한 것이므로 뺀다. 쓰기 전에 중단한 답변은 null이 아니라 빈 문자열이다.
 */
export function readTurns(state: Partial<ChatStateType>, waiting: boolean): Turn[] {
  const { history = [], clarification = null, choice = null, answer = null, stopped } = state;
  const current = history.at(-1);
  if (!current) return [];
  const past = history.slice(0, -1);
  if (answer === null && !waiting) return past;
  return [
    ...past,
    { ...current, ...readGrounds(state), clarification, choice, answer, stopped: stopped ?? false },
  ];
}
