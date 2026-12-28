import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseMessage } from "@langchain/core/messages";
import { ChatGoogle } from "@langchain/google";

/** 무료 한도에서 쓸 수 있고 응답이 빠른 모델. .env의 GEMINI_MODEL로 바꿀 수 있다. */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** 모델이 붐비면 응답이 끝없이 오지 않을 때가 있다 */
const TIMEOUT_MS = 30_000;

export function createGemini() {
  return new ChatGoogle({
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    apiKey: process.env.GEMINI_API_KEY,
    maxRetries: 1,
  });
}

/** AI를 쓸 수 없는 상태. 메시지를 화면에 그대로 보여준다. */
export class ModelUnavailableError extends Error {
  name = "ModelUnavailableError";
}

/**
 * 모델을 부르고 답변 글자를 돌려준다. schema를 넘기면 그 모양의 JSON으로 답하게 한다.
 * withStructuredOutput은 숨은 단계를 만들어 실행 기록에 갈림길로 잘못 남으므로 쓰지 않는다.
 */
export async function callModel(model: BaseChatModel, messages: BaseMessage[], schema?: Record<string, unknown>): Promise<string> {
  try {
    const options = { signal: AbortSignal.timeout(TIMEOUT_MS), ...(schema && { responseSchema: schema }) };
    const { text } = await model.invoke(messages, options);
    if (!text.trim()) throw new Error("모델이 빈 답을 보냈습니다.");
    return text;
  } catch (error) {
    throw toUserError(error);
  }
}

function toUserError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const unavailable = (message: string) => new ModelUnavailableError(message, { cause: error });
  if (error.name === "TimeoutError" || error.name === "AbortError") {
    return unavailable("AI가 제때 응답하지 않았어요. 잠시 뒤 다시 질문해 주세요.");
  }
  const { statusCode, data } = error as Error & { statusCode?: number; data?: unknown };
  if (statusCode === 429) {
    // 한도에는 1분 한도와 하루 한도가 있고, 어느 쪽인지는 응답의 quotaId나 설명에 적혀 온다
    return /per\s?day/i.test(`${error.message} ${JSON.stringify(data ?? "")}`)
      ? unavailable("오늘 쓸 수 있는 AI 사용량을 다 썼어요. 내일 다시 질문해 주세요.")
      : unavailable("지금 질문이 몰려 잠시 쉬어야 해요. 1분쯤 뒤에 다시 질문해 주세요.");
  }
  if (statusCode && statusCode >= 500) return unavailable("AI 서비스가 붐비고 있어요. 잠시 뒤 다시 질문해 주세요.");
  return error;
}
