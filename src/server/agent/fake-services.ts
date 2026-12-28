import { setTimeout as wait } from "node:timers/promises";
import type { CallbackManagerForLLMRun } from "@langchain/core/callbacks/manager";
import { BaseChatModel, type BaseChatModelCallOptions } from "@langchain/core/language_models/chat_models";
import { AIMessage, AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import { ChatGenerationChunk, type ChatResult as ModelResult } from "@langchain/core/outputs";
import type { Services } from "./graph";
import { type Search, WebSearchError } from "./web-search";

type Options = BaseChatModelCallOptions & { responseSchema?: unknown };

/**
 * 질문에 든 낱말로 답을 정하는 테스트용 모델. 무료 한도를 쓰지 않고 늘 똑같이 답한다.
 * "노트북 추천"은 되묻고, "전시"나 "검색"은 검색하고, 나머지는 바로 답한다. "한도 초과"는 실패한다.
 */
class FakeModel extends BaseChatModel<Options> {
  constructor(private readonly delayMs: number) {
    super({ maxRetries: 0 });
  }

  _llmType() {
    return "fake";
  }

  getLsParams(options: this["ParsedCallOptions"]) {
    return { ...super.getLsParams(options), ls_model_name: "fake-model" };
  }

  async _generate(messages: BaseMessage[], options: this["ParsedCallOptions"]): Promise<ModelResult> {
    await wait(slower(this.delayMs, messages.at(-1)!.text), undefined, { signal: options.signal });
    const text = options.responseSchema ? judge(messages.at(-1)!.text) : reply(messages);
    const usage_metadata = { input_tokens: 100, output_tokens: 20, total_tokens: 120 };
    return { generations: [{ text, message: new AIMessage({ content: text, usage_metadata }) }] };
  }

  /** 실제 모델처럼 글을 몇 글자씩 나눠 보내고, 토큰은 조각마다 늘어난 만큼만 보낸다 */
  async *_streamResponseChunks(messages: BaseMessage[], options: this["ParsedCallOptions"], run?: CallbackManagerForLLMRun) {
    const chunkDelayMs = slower(this.delayMs, messages.at(-1)!.text) / 5;
    const parts = reply(messages).match(/[^]{1,5}/g)!;
    for (const [index, text] of parts.entries()) {
      await wait(chunkDelayMs, undefined, { signal: options.signal });
      const [input_tokens, output_tokens] = index === 0 ? [100, 20] : [0, 0];
      const usage_metadata = { input_tokens, output_tokens, total_tokens: input_tokens + output_tokens };
      yield new ChatGenerationChunk({ text, message: new AIMessageChunk({ content: text, usage_metadata }) });
      await run?.handleLLMNewToken(text);
    }
  }
}

function judge(asked: string) {
  const judgment = { reason: "바로 답할 수 있어요.", action: "answer", searchQuery: "", clarifyPrompt: "", clarifyOptions: [] as string[] };
  if (asked.includes("한도 초과")) {
    throw Object.assign(new Error("quota exceeded"), { statusCode: 429, data: { quotaId: "GenerateRequestsPerDayPerProject" } });
  }
  if (asked.includes("노트북 추천") && !asked.includes("내 답:")) {
    Object.assign(judgment, {
      reason: "용도에 따라 추천이 달라져요.",
      action: "clarify",
      clarifyPrompt: "어디에 쓸 노트북이에요?",
      clarifyOptions: ["사무용", "게임용"],
    });
  } else if (/노트북 추천|전시|검색/.test(asked)) {
    Object.assign(judgment, { reason: "최신 정보가 필요해요.", action: "search", searchQuery: asked.split("\n")[0] });
  }
  return JSON.stringify(judgment);
}

function reply(messages: BaseMessage[]) {
  const [question, ...rest] = messages.at(-1)!.text.split("\n");
  const choice = rest.join("\n").match(/내 답: (.*)\)$/)?.[1];
  const earlier = messages.filter((m) => m.type === "human").slice(0, -1).map((m) => m.text);
  const cited = messages[0].text.includes("<검색 결과>") ? " [1]" : "";
  return `‘${choice ? `${question} → ${choice}` : question}’에 대한 답이에요.${cited}${earlier.length ? ` 앞에서는 ${earlier.join(", ")}을(를) 물었어요.` : ""}`;
}

/** 진행 중인 화면을 확인할 수 있게, "천천히"가 든 질문은 오래 걸린다 */
const slower = (ms: number, text: string) => (text.includes("천천히") ? ms * 15 : ms);

export function createFakeServices(delayMs = 0): Services {
  const search: Search = async (query, signal) => {
    await wait(slower(delayMs, query), undefined, { signal });
    if (query.includes("검색 실패")) throw new WebSearchError("검색 서비스가 요청을 거절했습니다. (HTTP 432)");
    return [
      { title: "첫 번째 문서", url: "https://example.com/1", content: `${query}에 관한 내용` },
      { title: "두 번째 문서", url: "https://example.com/2", content: "다른 내용" },
    ];
  };
  return { model: new FakeModel(delayMs), search };
}
