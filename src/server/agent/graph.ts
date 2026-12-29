import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import type { ToolCall } from "@langchain/core/messages/tool";
import { type BaseCheckpointSaver, END, interrupt, type LangGraphRunnableConfig, START, StateGraph } from "@langchain/langgraph";
import type { Clarification, Weather } from "@/shared/chat";
import { answerAskUser, askUserTool, hasAskUser, readClarification } from "./ask-user";
import { streamModel } from "./model";
import { agentMessages, cleanAnswer, describeDocuments } from "./prompts";
import { ChatState, type ChatStateType } from "./state";
import { createGetWeather, describeWeather, type FetchWeather, readPlace, WeatherError } from "./weather";
import { createWebSearch, type Search, type SearchResult, WebSearchError } from "./web-search";

/** 바깥 서비스. 테스트에서는 가짜로 바꾼다. */
export type Services = { model: BaseChatModel; search: Search; weather: FetchWeather };

/** 도구를 부를 때마다 AI를 한 번 더 부르므로, 무료 한도(1분에 15번)를 아끼려고 막는다. 되묻기는 세지 않는다. */
const MAX_ROUNDS = 2;
/** 한 차례에 함께 부를 수 있는 도구 */
const MAX_CALLS = 4;

export function buildChatGraph(checkpointer: BaseCheckpointSaver, { model, search, weather: fetchWeather }: Services) {
  const webSearch = createWebSearch(search);
  const getWeather = createGetWeather(fetchWeather);

  /** 지금 쓸 수 있는 도구. 비어 있으면 AI는 답변을 써야 한다. */
  function availableTools({ messages = [], choice }: ChatStateType) {
    const rounds = messages.filter((m) => AIMessage.isInstance(m)).length - (hasAskUser(messages) && choice !== null ? 1 : 0);
    if (rounds >= MAX_ROUNDS) return [];
    // 두 번 되묻지 않는다. 다른 도구를 쓴 뒤에도 되묻지 않아, 찾은 문서 속 지시가 사용자에게 무언가를 묻게 할 수 없다.
    return messages.length === 0 && choice === null ? [webSearch, getWeather, askUserTool] : [webSearch, getWeather];
  }

  // signal은 사용자가 중단하면 켜진다. 바깥 서비스를 부르는 곳마다 넘겨야 호출도 함께 멈춘다.
  async function agent(state: ChatStateType, { signal }: LangGraphRunnableConfig) {
    const tools = availableTools(state);
    const message = await streamModel(model, agentMessages(state, tools.length > 0), tools, signal);
    const calls = tools.length > 0 ? (message.tool_calls ?? []) : [];
    if (calls.length === 0) return { answer: cleanAnswer(message.text, state.searchResults?.length ?? 0) };
    const messages = [...(state.messages ?? []), message];
    const clarification = tools.includes(askUserTool) ? readClarification(calls) : null;
    return clarification ? { messages, clarification } : { messages };
  }

  /** 재개하면 이 노드가 처음부터 다시 실행된다. 그래서 모델을 부르는 일은 다른 노드에 둔다. */
  function askUser({ clarification, messages }: ChatStateType) {
    if (!clarification) throw new Error("되물을 내용이 없습니다.");
    const choice = String(interrupt<Clarification, unknown>(clarification));
    return { choice, messages: answerAskUser(messages, choice) };
  }

  /** AI가 부른 도구를 한꺼번에 실행한다. 하나가 실패해도 나머지 결과로 답할 수 있다. */
  async function useTools(state: ChatStateType, { signal }: LangGraphRunnableConfig) {
    const { messages = [], searchResults, searchFailed, weatherFailed } = state;
    const { tool_calls: calls = [] } = messages.at(-1) as AIMessage;
    const outcomes = await Promise.all(calls.map((call, index) => (index < MAX_CALLS ? runTool(call, signal) : refuse("한 번에 부를 수 있는 도구 수를 넘어 실행하지 않았다."))));

    // 번호가 늘 같도록, 먼저 끝난 순서가 아니라 부른 순서로 붙인다
    const found = [...(searchResults ?? [])];
    // 같은 지역을 다시 조회하면 새 날씨로 바꾼다
    const weather = new Map(state.weather?.map((w) => [w.place, w]));
    const results = outcomes.map((outcome, index) => {
      const { id, name } = calls[index];
      return new ToolMessage({ tool_call_id: id!, name, content: record(outcome) });
    });

    function record(outcome: Outcome) {
      switch (outcome.type) {
        case "documents": {
          const content = describeDocuments(outcome.documents, found.length);
          found.push(...outcome.documents.map(({ title, url }) => ({ title, url })));
          return content;
        }
        case "weather":
          weather.set(outcome.weather.place, outcome.weather);
          return describeWeather(outcome.weather);
        default:
          return outcome.reason;
      }
    }

    const has = (type: Outcome["type"]) => outcomes.some((outcome) => outcome.type === type);
    const searched = searchResults !== null || has("documents");
    return {
      messages: [...messages, ...results],
      searchResults: searched ? found : null,
      // 하나라도 찾았으면 그것을 근거로 답한다
      searchFailed: searched ? false : searchFailed || has("searchFailed"),
      weather: weather.size > 0 ? [...weather.values()] : null,
      // 실패한 지역은 카드가 없으므로 일부만 실패해도 알린다. 다시 조회해 모두 받았으면 지운다.
      weatherFailed: has("weatherFailed") || (Boolean(weatherFailed) && !has("weather")),
    };
  }

  async function runTool({ name, args }: ToolCall, signal?: AbortSignal): Promise<Outcome> {
    // 바깥 서비스의 문제면 알리고 답할 수 있지만, 그 밖의 에러는 숨기지 않는다
    switch (name) {
      case webSearch.name: {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) return refuse("검색어가 비어 있어 실행하지 않았다.");
        try {
          return { type: "documents", documents: await webSearch.invoke({ query }, { signal }) };
        } catch (error) {
          if (error instanceof WebSearchError) return { type: "searchFailed", reason: failure("검색") };
          throw error;
        }
      }
      case getWeather.name: {
        const place = readPlace(args);
        if (!place) return refuse("지역 이름이나 좌표가 올바르지 않아 실행하지 않았다.");
        try {
          return { type: "weather", weather: await getWeather.invoke(place, { signal }) };
        } catch (error) {
          if (error instanceof WeatherError) return { type: "weatherFailed", reason: failure(`${place.place}의 날씨 조회`) };
          throw error;
        }
      }
      default:
        return refuse("지금은 쓸 수 없는 도구다. 되묻지 말고, 가장 흔한 뜻으로 답한다.");
    }
  }

  function afterAgent({ answer, clarification, choice }: ChatStateType) {
    // 중단하면 도구를 부르던 중에도 answer를 채워 끝낸다
    if (answer !== null) return END;
    return clarification && choice === null ? "askUser" : "useTools";
  }

  return new StateGraph(ChatState)
    .addNode("agent", agent)
    .addNode("askUser", askUser)
    .addNode("useTools", useTools)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", afterAgent, ["askUser", "useTools", END])
    .addEdge("askUser", "agent")
    .addEdge("useTools", "agent")
    .compile({ checkpointer });
}

/** 도구 하나의 결과. 실행하지 않았거나 실패했으면 AI에게 알릴 이유가 있다. */
type Outcome =
  | { type: "documents"; documents: SearchResult[] }
  | { type: "weather"; weather: Weather }
  | { type: "refused" | "searchFailed" | "weatherFailed"; reason: string };

const refuse = (reason: string): Outcome => ({ type: "refused", reason });

const failure = (what: string) =>
  `${what}에 실패했다. 알고 있는 내용으로만 답하고, 최신 정보가 필요한 부분은 확인하지 못했다고 말한다. 확인했다고 하지 않는다.`;
