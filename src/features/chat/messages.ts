import type { ChatResult, Clarification, Grounds, Step, Turn } from "@/shared/chat";
import { readFindings, splitAtWait } from "./steps";

export type Message = { id: string } & (
  // before: 이 질문을 하기 직전의 대화 상태. 질문을 고치면 여기로 돌아간다.
  | { type: "question"; text: string; before: string | null }
  // startedAt: 걸린 시간을 재기 시작한 시각(ms)
  | { type: "steps"; steps: Step[]; running: boolean; startedAt: number }
  | { type: "error"; text: string }
  // 쓰는 중이거나 끝까지 받지 못한 답변은 traceId가 null이다
  | ({ type: "answer"; text: string; traceId: string | null; stopped: boolean } & Grounds)
  | { type: "clarify"; clarification: Clarification; choice: string | null }
);

export function toMessage(id: string, result: ChatResult): Message {
  if (result.status === "waiting") return { id, type: "clarify", clarification: result.clarification, choice: null };
  const { status, answer, traceId, sources, searchFailed, weather, weatherFailed, pages } = result;
  return { id, type: "answer", text: answer, traceId, sources, searchFailed, weather, weatherFailed, pages, stopped: status === "canceled" };
}

/** 새로 온 글자를 쓰는 중인 답변에 이어 붙인다 */
export function appendText(messages: Message[], id: string, stepsId: string, text: string): Message[] {
  if (messages.some((m) => m.id === id)) return messages.map((m) => (m.id === id && m.type === "answer" ? { ...m, text: m.text + text } : m));
  // 날씨 카드와 실패 안내는 답변 위에 있어서, 다 쓴 뒤에 나타나면 읽던 글이 밀려난다
  const steps = messages.find((m) => m.id === stepsId);
  const { searchFailed, weather, weatherFailed, pages } = readFindings(steps?.type === "steps" ? steps.steps : []);
  return [...messages, { id, type: "answer", text, traceId: null, sources: null, searchFailed, weather, weatherFailed, pages, stopped: false }];
}

/** 불러온 대화를 처음 주고받을 때와 같은 모양으로 바꾼다. failure는 실패한 질문에 보여줄 문장이다. */
export function toMessages(turn: Turn, steps: Step[] = [], failure: string): Message[] {
  const { question, before, clarification, choice, answer, traceId, sources, searchFailed, weather, weatherFailed, pages, stopped = false, failed } = turn;
  const [asking, answering] = splitAtWait(steps);
  const stepsMessage = (own: Step[]): Message[] =>
    own.length > 0 ? [{ id: crypto.randomUUID(), type: "steps", steps: own, running: false, startedAt: 0 }] : [];
  const messages: Message[] = [{ id: crypto.randomUUID(), type: "question", text: question, before }];
  messages.push(...stepsMessage(asking));
  if (clarification) messages.push({ id: crypto.randomUUID(), type: "clarify", clarification, choice });
  messages.push(...stepsMessage(answering));
  if (failed) messages.push({ id: crypto.randomUUID(), type: "error", text: failure });
  else if (answer !== null) messages.push({ id: crypto.randomUUID(), type: "answer", text: answer, traceId, sources, searchFailed, weather, weatherFailed, pages, stopped });
  return messages;
}
