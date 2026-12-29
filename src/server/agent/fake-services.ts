import { setTimeout as wait } from "node:timers/promises";
import type { CallbackManagerForLLMRun } from "@langchain/core/callbacks/manager";
import { BaseChatModel, type BaseChatModelCallOptions, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import { AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import { ChatGenerationChunk, type ChatResult as ModelResult } from "@langchain/core/outputs";
import type { Services } from "./graph";
import { type Search, WebSearchError } from "./web-search";

type Options = BaseChatModelCallOptions & { tools?: BindToolsInput[] };
type Call = { name: string; args: Record<string, unknown> };

/**
 * 질문에 든 낱말로 답을 정하는 테스트용 모델. 무료 한도를 쓰지 않고 늘 똑같이 답한다.
 * "노트북 추천"은 되묻고, "전시"나 "검색"은 검색하고, 나머지는 바로 답한다. "한도 초과"는 실패한다.
 * "따로 검색"은 한 번에 두 개를 검색하고, "거듭 검색"은 쓸 수 있는 한 계속 검색한다.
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

  bindTools(tools: BindToolsInput[]) {
    return this.withConfig({ tools } as Partial<Options>);
  }

  async _generate(): Promise<ModelResult> {
    throw new Error("답변은 늘 나눠 받습니다.");
  }

  /** 실제 모델처럼 글을 몇 글자씩 나눠 보내고, 토큰은 조각마다 늘어난 만큼만 보낸다. 도구 요청은 한 번에 온다. */
  async *_streamResponseChunks(messages: BaseMessage[], options: this["ParsedCallOptions"], run?: CallbackManagerForLLMRun) {
    const { question } = readQuestion(messages);
    const delayMs = slower(this.delayMs, question);
    await wait(delayMs, undefined, { signal: options.signal });
    const calls = chooseTools(messages, (options.tools ?? []).map((tool) => String((tool as { name: unknown }).name)));
    if (calls.length > 0) {
      const tool_call_chunks = calls.map(({ name, args }, index) => ({
        type: "tool_call_chunk" as const, name, args: JSON.stringify(args), id: crypto.randomUUID(), index,
      }));
      const usage_metadata = { input_tokens: 100, output_tokens: 20, total_tokens: 120 };
      yield new ChatGenerationChunk({ text: "", message: new AIMessageChunk({ content: "", tool_call_chunks, usage_metadata }) });
      return;
    }
    const parts = reply(messages).match(/[^]{1,5}/g)!;
    for (const [index, text] of parts.entries()) {
      await wait(delayMs / 5, undefined, { signal: options.signal });
      const [input_tokens, output_tokens] = index === 0 ? [100, 20] : [0, 0];
      const usage_metadata = { input_tokens, output_tokens, total_tokens: input_tokens + output_tokens };
      yield new ChatGenerationChunk({ text, message: new AIMessageChunk({ content: text, usage_metadata }) });
      await run?.handleLLMNewToken(text);
    }
  }
}

/** 지금 질문과, 그 질문에서 이미 받은 도구 결과 */
function readQuestion(messages: BaseMessage[]) {
  const index = messages.findLastIndex((m) => m.type === "human");
  const [question, ...rest] = messages[index].text.split("\n");
  const results = messages.slice(index + 1).filter((m) => m.type === "tool");
  const choice = results.find((m) => m.name === "askUser")?.text ?? rest.join("\n").match(/내 답: (.*)\)$/)?.[1];
  return { question, choice, results };
}

function chooseTools(messages: BaseMessage[], tools: string[]): Call[] {
  const { question, results } = readQuestion(messages);
  if (question.includes("한도 초과")) {
    throw Object.assign(new Error("quota exceeded"), { statusCode: 429, data: { quotaId: "GenerateRequestsPerDayPerProject" } });
  }
  if (question.includes("노트북 추천") && tools.includes("askUser")) {
    return [{ name: "askUser", args: { prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] } }];
  }
  const searched = results.some((m) => m.name === "webSearch");
  if (!tools.includes("webSearch") || !/노트북 추천|전시|검색/.test(question) || (searched && !question.includes("거듭 검색"))) return [];
  const queries = question.includes("따로 검색") ? [`${question} 하나`, `${question} 둘`] : [question];
  return queries.map((query) => ({ name: "webSearch", args: { query } }));
}

function reply(messages: BaseMessage[]) {
  const { question, choice, results } = readQuestion(messages);
  const earlier = messages.filter((m) => m.type === "human").slice(0, -1).map((m) => m.text);
  const cited = results.some((m) => m.text.startsWith("[1]")) ? " [1]" : "";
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
