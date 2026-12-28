import type { ChatError, ChatEvent, ChatResult, Conversation, Rewind, Step } from "@/shared/chat";

const NO_ANSWER = "서버 응답을 읽지 못했어요.";
const DISCONNECTED = "답변을 받다가 연결이 끊겼어요. 새로고침하면 답변을 볼 수 있어요.";

async function send(url: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error("서버에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.");
  }
  if (response.ok) return response;
  const data = (await response.json().catch(() => null)) as ChatError | null;
  throw new Error(data?.error ?? NO_ANSWER);
}

export async function loadConversation(threadId: string): Promise<Conversation> {
  const response = await send(`/api/chat/${threadId}`);
  return response.json().catch(() => {
    throw new Error(NO_ANSWER);
  });
}

/** 한 줄에 하나씩 오는 JSON을 읽는다. 한 줄이 여러 조각으로 나뉘어 올 수 있다. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as ChatEvent;
  }
}

async function run(url: string, body: unknown, onStep: (step: Step) => void): Promise<ChatResult> {
  const response = await send(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let last: ChatEvent | null = null;
  try {
    for await (const event of readEvents(response.body!)) {
      if (event.type === "step") onStep(event.step);
      else last = event;
    }
  } catch {
    throw new Error(DISCONNECTED);
  }
  if (last?.type === "error") throw new Error(last.error);
  if (last?.type !== "result") throw new Error(DISCONNECTED);
  return last.result;
}

type Question = { threadId: string; question: string; nickname: string; rewind?: Rewind };

export const sendQuestion = (question: Question, onStep: (step: Step) => void) => run("/api/chat", question, onStep);

export const sendChoice = (threadId: string, choice: string, onStep: (step: Step) => void) =>
  run("/api/chat/resume", { threadId, choice }, onStep);
