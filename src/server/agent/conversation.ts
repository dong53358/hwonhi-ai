import type { Grounds, Turn } from "@/shared/chat";
import type { ChatStateType } from "./state";

/** 검색 결과의 본문은 길어서 대화 기록에는 제목과 주소만 남긴다 */
export function readGrounds({ searchResults, searchFailed }: Partial<ChatStateType>): Grounds {
  return { sources: searchResults?.map(({ title, url }) => ({ title, url })) ?? null, searchFailed: searchFailed ?? false };
}

export function newTurn(asked: Pick<Turn, "question" | "nickname" | "traceId" | "before">): Turn {
  return { ...asked, clarification: null, choice: null, answer: null, sources: null, searchFailed: false };
}

/**
 * 상태에서 지금까지의 대화를 읽는다. 마지막 질문의 답변과 근거는 상태의 다른 값에 있어 여기서 채운다.
 * 답변도 없고 기다리지도 않는 마지막 질문은 실패한 것이므로 뺀다.
 */
export function readTurns(state: Partial<ChatStateType>, waiting: boolean): Turn[] {
  const { history = [], clarification, choice, answer } = state;
  const current = history.at(-1);
  if (!current) return [];
  const past = history.slice(0, -1);
  if (!answer && !waiting) return past;
  return [
    ...past,
    { ...current, ...readGrounds(state), clarification: clarification ?? null, choice: choice ?? null, answer: answer ?? null },
  ];
}
