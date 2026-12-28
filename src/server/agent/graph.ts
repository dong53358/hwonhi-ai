import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { type BaseCheckpointSaver, END, interrupt, START, StateGraph } from "@langchain/langgraph";
import type { Clarification } from "@/shared/chat";
import { callModel } from "./model";
import { dropUnknownCitations, JUDGMENT_SCHEMA, judgeMessages, readJudgment, replyMessages } from "./prompts";
import { ChatState, type ChatStateType } from "./state";
import { createWebSearch, type Search, WebSearchError } from "./web-search";

/** 바깥 서비스. 테스트에서는 가짜로 바꾼다. */
export type Services = { model: BaseChatModel; search: Search };

export function buildChatGraph(checkpointer: BaseCheckpointSaver, { model, search }: Services) {
  const webSearch = createWebSearch(search);

  async function judge(state: ChatStateType) {
    return readJudgment(await callModel(model, judgeMessages(state), JUDGMENT_SCHEMA), state);
  }

  /** 재개하면 이 노드가 처음부터 다시 실행된다. 그래서 모델을 부르는 일은 다른 노드에 둔다. */
  function askUser({ clarification }: ChatStateType) {
    if (!clarification) throw new Error("되물을 내용이 없습니다.");
    return { choice: String(interrupt<Clarification, unknown>(clarification)) };
  }

  async function searchWeb({ searchQuery }: ChatStateType) {
    try {
      return { searchResults: await webSearch.invoke({ query: searchQuery! }), searchFailed: false };
    } catch (error) {
      // 검색 서비스의 문제면 알리고 답할 수 있지만, 그 밖의 에러는 숨기지 않는다
      if (error instanceof WebSearchError) return { searchResults: null, searchFailed: true };
      throw error;
    }
  }

  async function reply(state: ChatStateType) {
    const answer = await callModel(model, replyMessages(state));
    return { answer: dropUnknownCitations(answer.trim(), state.searchResults?.length ?? 0) };
  }

  function afterJudge({ action }: ChatStateType) {
    if (action === "clarify") return "askUser";
    return action === "search" ? "searchWeb" : "reply";
  }

  return new StateGraph(ChatState)
    .addNode("judge", judge)
    .addNode("askUser", askUser)
    .addNode("searchWeb", searchWeb)
    .addNode("reply", reply)
    .addEdge(START, "judge")
    .addConditionalEdges("judge", afterJudge, ["askUser", "searchWeb", "reply"])
    // 사용자의 답을 듣고 다시 판단한다. 두 번 되묻지는 않는다.
    .addEdge("askUser", "judge")
    .addEdge("searchWeb", "reply")
    .addEdge("reply", END)
    .compile({ checkpointer });
}
