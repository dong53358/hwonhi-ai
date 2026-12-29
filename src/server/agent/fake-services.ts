import { setTimeout as wait } from "node:timers/promises";
import type { CallbackManagerForLLMRun } from "@langchain/core/callbacks/manager";
import { BaseChatModel, type BaseChatModelCallOptions, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import { AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import { ChatGenerationChunk, type ChatResult as ModelResult } from "@langchain/core/outputs";
import type { Services } from "./graph";
import { PageError, type ReadPages, urlsIn } from "./read-page";
import { type FetchWeather, WeatherError } from "./weather";
import { type Search, WebSearchError } from "./web-search";

type Options = BaseChatModelCallOptions & { tools?: BindToolsInput[] };
type Call = { name: string; args: Record<string, unknown> };

/**
 * 질문에 든 낱말로 답을 정하는 테스트용 모델. 무료 한도를 쓰지 않고 늘 똑같이 답한다.
 * "노트북 추천"은 되묻고, "전시"나 "검색"은 검색하고, 나머지는 바로 답한다. "한도 초과"는 실패한다.
 * "날씨"는 질문에 든 지역의 날씨를 조회하고, 지역이 없으면 되묻는다.
 * 주소가 있거나 "그 문서"를 물으면 문서를 읽는다. 주소에 missing이 들면 열지 못하고, long이 들면 앞부분만 읽는다.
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
  const { question, choice, results } = readQuestion(messages);
  if (question.includes("한도 초과")) {
    throw Object.assign(new Error("quota exceeded"), { statusCode: 429, data: { quotaId: "GenerateRequestsPerDayPerProject" } });
  }
  if (question.includes("노트북 추천") && tools.includes("askUser")) {
    return [{ name: "askUser", args: { prompt: "어디에 쓸 노트북이에요?", options: ["사무용", "게임용"] } }];
  }
  const places = Object.keys(PLACES).filter((place) => `${question} ${choice}`.includes(place));
  if (question.includes("날씨") && places.length === 0 && tools.includes("askUser")) {
    return [{ name: "askUser", args: { prompt: "어느 지역의 날씨가 궁금하세요?", options: ["서울", "부산"] } }];
  }
  const calls: Call[] = [];
  const used = (name: string) => results.some((m) => m.name === name);
  if (tools.includes("getWeather") && question.includes("날씨") && !used("getWeather")) {
    calls.push(...places.map((place) => ({ name: "getWeather", args: { place, ...PLACES[place] } })));
  }
  const urls = urlsIn(question);
  if (tools.includes("readPage") && (urls.length > 0 || question.includes("그 문서")) && !used("readPage")) {
    calls.push({ name: "readPage", args: { numbers: urls.length > 0 ? urls.map((_, i) => i + 1) : [1] } });
  }
  if (tools.includes("webSearch") && /노트북 추천|전시|검색/.test(question) && (!used("webSearch") || question.includes("거듭 검색"))) {
    const queries = question.includes("따로 검색") ? [`${question} 하나`, `${question} 둘`] : [question];
    calls.push(...queries.map((query) => ({ name: "webSearch", args: { query } })));
  }
  return calls;
}

const PLACES: Record<string, { latitude: number; longitude: number }> = {
  서울: { latitude: 37.57, longitude: 126.98 },
  부산: { latitude: 35.18, longitude: 129.08 },
  // 조회에 늘 실패하는 지역
  없는섬: { latitude: 0, longitude: 0 },
};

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
  const weather: FetchWeather = async (place, signal) => {
    await wait(delayMs, undefined, { signal });
    if (place.place === "없는섬") throw new WeatherError("날씨 서비스가 요청을 거절했습니다. (HTTP 429)");
    const conditions = ["맑음", "구름 조금", "흐림", "비", "눈", "안개", "뇌우"];
    return {
      ...place,
      current: { time: "2026-12-29T21:00", condition: "맑음", temperature: -0.5, feelsLike: -3.6 },
      days: conditions.map((condition, i) => ({
        date: new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10), condition, min: -6.3 - i, max: 2.2 - i, rainChance: i * 10,
      })),
    };
  };
  const readPages: ReadPages = async (urls, signal) => {
    await wait(delayMs, undefined, { signal });
    if (urls.every((url) => url.includes("missing"))) throw new PageError("문서를 열지 못했습니다.");
    return urls.map((url) => {
      if (url.includes("missing")) return { url, title: url, result: "failed", content: "" };
      return { url, title: `${new URL(url).pathname} 문서`, result: url.includes("long") ? "cut" : "full", content: "읽은 본문" };
    });
  };
  return { model: new FakeModel(delayMs), search, weather, readPages };
}
