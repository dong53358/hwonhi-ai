import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseMessage } from "@langchain/core/messages";
import { ChatGoogle } from "@langchain/google";

/** 무료 한도에서 쓸 수 있고 응답이 빠른 모델. .env의 GEMINI_MODEL로 바꿀 수 있다. */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** 모델이 붐비면 응답이 끝없이 오지 않을 때가 있다. 글자를 받는 중이면 다음 글자를 기다리는 시간이다. */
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
 * 모델을 부르고 schema 모양의 JSON 글자를 돌려준다.
 * withStructuredOutput은 숨은 단계를 만들어 실행 기록에 갈림길로 잘못 남으므로 쓰지 않는다.
 */
export function callModel(model: BaseChatModel, messages: BaseMessage[], schema: Record<string, unknown>, signal?: AbortSignal) {
  return withTimeout(signal, async (signal) => {
    const options = { signal, responseSchema: schema };
    return (await model.invoke(messages, options)).text;
  });
}

/** 답변을 조각으로 받아 합친 글을 돌려준다. 받는 도중의 글자는 추적 수집기가 콜백으로 받아 화면에 보낸다. */
export function streamModel(model: BaseChatModel, messages: BaseMessage[], signal?: AbortSignal) {
  return withTimeout(signal, async (signal, keepWaiting) => {
    let text = "";
    for await (const chunk of await model.stream(messages, { signal })) {
      keepWaiting();
      text += chunk.text;
    }
    // 중단했을 때 에러 없이 끝나는 모델이 있어도 다 쓴 답변으로 여기지 않는다
    signal.throwIfAborted();
    return text;
  });
}

/** 사용자가 중단하거나 응답이 TIMEOUT_MS 동안 없으면 호출을 멈춘다. keepWaiting을 부르면 시간을 다시 잰다. */
async function withTimeout(
  stopSignal: AbortSignal | undefined,
  call: (signal: AbortSignal, keepWaiting: () => void) => Promise<string>,
): Promise<string> {
  const timeout = new AbortController();
  const start = () => setTimeout(() => timeout.abort(new DOMException("응답이 없습니다.", "TimeoutError")), TIMEOUT_MS);
  let timer = start();
  try {
    const signal = AbortSignal.any([timeout.signal, ...(stopSignal ? [stopSignal] : [])]);
    const text = await call(signal, () => {
      clearTimeout(timer);
      timer = start();
    });
    if (!text.trim()) throw new Error("모델이 빈 답을 보냈습니다.");
    return text;
  } catch (error) {
    throw toUserError(error);
  } finally {
    clearTimeout(timer);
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
