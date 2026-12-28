import type { ChatError, ChatResult, Rewind } from "@/shared/chat";

async function post(url: string, body: unknown): Promise<ChatResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("서버에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.");
  }
  const data = (await response.json().catch(() => null)) as ChatResult | ChatError | null;
  if (!data || "error" in data) throw new Error(data?.error ?? "서버 응답을 읽지 못했어요.");
  return data;
}

export const sendQuestion = (threadId: string, question: string, rewind?: Rewind) =>
  post("/api/chat", { threadId, question, rewind });

export const sendDecision = (threadId: string, approved: boolean) =>
  post("/api/chat/resume", { threadId, approved });
