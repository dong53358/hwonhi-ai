import type { ChatError, ChatResult, Conversation, Rewind } from "@/shared/chat";

async function request<T extends object>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error("서버에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.");
  }
  const data = (await response.json().catch(() => null)) as T | ChatError | null;
  if (!data || "error" in data) throw new Error(data?.error ?? "서버 응답을 읽지 못했어요.");
  return data;
}

const post = (url: string, body: unknown) =>
  request<ChatResult>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const loadConversation = (threadId: string) => request<Conversation>(`/api/chat/${threadId}`);

export const sendQuestion = (threadId: string, question: string, nickname: string, rewind?: Rewind) =>
  post("/api/chat", { threadId, question, nickname, rewind });

export const sendDecision = (threadId: string, approved: boolean) =>
  post("/api/chat/resume", { threadId, approved });
