import type { ChatError, ChatEvent, ChatListeners, ChatResult, Conversation, PastThread, QuestionUsage, Rewind } from "@/shared/chat";

const NO_ANSWER = "서버 응답을 읽지 못했어요.";
const DISCONNECTED = "답변을 받다가 연결이 끊겼어요. 새로고침하면 결과를 확인할 수 있어요.";
/**
 * 이만큼 아무 소식이 없으면 연결이 끊긴 것으로 본다. 와이파이가 바뀌면 에러 없이 조용히 끊기기도 한다.
 * 서버가 모델을 기다리는 시간(30초)보다 길어야 한다.
 */
const SILENCE_MS = 45_000;

/** 하루 질문 횟수를 다 써서 서버가 받지 않은 질문 */
export class QuestionLimitError extends Error {
  name = "QuestionLimitError";
}

/** expected는 에러로 보지 않고 그대로 돌려줄 상태 코드 */
async function send(url: string, init?: RequestInit, expected: number[] = []) {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 뒤 다시 시도해 주세요.");
  }
  if (response.ok || expected.includes(response.status)) return response;
  const data = (await response.json().catch(() => null)) as ChatError | null;
  throw new (response.status === 429 ? QuestionLimitError : Error)(data?.error ?? NO_ANSWER);
}

/** 없거나 이 브라우저의 것이 아닌 대화면 null. 주소를 잘못 써서 ID의 형식이 틀려도(400) 없는 대화로 본다. */
export async function loadConversation(threadId: string): Promise<Conversation | null> {
  const response = await send(`/api/chat/${threadId}`, undefined, [400, 404]);
  if (!response.ok) return null;
  return response.json().catch(() => {
    throw new Error(NO_ANSWER);
  });
}

/** 다른 탭에서 먼저 지워 이미 없는 대화(404)도 지운 것으로 본다 */
export const deleteConversation = (threadId: string) => send(`/api/chat/${threadId}`, { method: "DELETE" }, [404]);

export async function loadThreads(): Promise<PastThread[]> {
  return (await send("/api/threads")).json();
}

/** 횟수를 제한하지 않는 서버면 null */
export async function loadUsage(): Promise<QuestionUsage | null> {
  return (await send("/api/usage")).json();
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

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

async function run(url: string, body: unknown, { onStep, onText }: ChatListeners): Promise<ChatResult> {
  const connection = new AbortController();
  const startTimer = () => setTimeout(() => connection.abort(), SILENCE_MS);
  let timer = startTimer();
  let last: ChatEvent | null = null;
  try {
    const response = await send(url, { ...postJson(body), signal: connection.signal });
    try {
      for await (const event of readEvents(response.body!)) {
        clearTimeout(timer);
        timer = startTimer();
        if (event.type === "step") onStep?.(event.step);
        else if (event.type === "text") onText?.(event.text);
        else last = event;
      }
    } catch {
      throw new Error(DISCONNECTED);
    }
  } finally {
    clearTimeout(timer);
  }
  if (last?.type === "error") throw new Error(last.error);
  if (last?.type !== "result") throw new Error(DISCONNECTED);
  return last.result;
}

type Question = { threadId: string; question: string; nickname: string; rewind?: Rewind };

export const sendQuestion = (question: Question, listeners: ChatListeners) => run("/api/chat", question, listeners);

export const sendChoice = (threadId: string, choice: string, listeners: ChatListeners) =>
  run("/api/chat/resume", { threadId, choice }, listeners);

/** 중단을 요청한다. 그때까지의 답변은 답변을 받던 요청의 결과로 온다. */
export const sendStop = (threadId: string) => send("/api/chat/stop", postJson({ threadId }));
