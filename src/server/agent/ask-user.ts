import { AIMessage, type BaseMessage, ToolMessage } from "@langchain/core/messages";
import type { ToolCall } from "@langchain/core/messages/tool";
import { z } from "zod";
import type { Clarification } from "@/shared/chat";

/** 사람에게 물어보는 도구. 결과를 사용자가 주므로 실행하지 않고, 그래프가 askUser 노드에서 멈춘다. */
export const askUserTool = {
  name: "askUser",
  description:
    "사용자에게 되묻는다. 답이 완전히 달라지는 조건이 빠져 있고, 앞의 대화로도 알 수 없을 때만 쓴다. 예를 들어 용도나 예산 없이 물건을 추천해 달라거나, 지역 없이 맛집을 추천해 달라는 경우다. 다른 도구와 함께 부르지 않는다.",
  schema: z.object({
    prompt: z.string().describe("되물을 한 문장. 가장 중요한 조건 하나만 묻는다"),
    options: z.array(z.string()).describe("서로 겹치지 않는 짧은 보기 2~3개"),
  }),
};

/** AI가 되묻자고 했으면 그 내용을 읽는다. 고를 것이 없는 질문은 보여주지 않는다. */
export function readClarification(calls: ToolCall[]): Clarification | null {
  const args = askUserTool.schema.safeParse(calls.find((call) => call.name === askUserTool.name)?.args).data;
  if (!args) return null;
  const prompt = args.prompt.trim();
  const options = [...new Set(args.options.map((option) => option.trim()).filter(Boolean))].slice(0, 3);
  return prompt && options.length >= 2 ? { prompt, options } : null;
}

const asks = (message: BaseMessage) => AIMessage.isInstance(message) && (message.tool_calls ?? []).some((call) => call.name === askUserTool.name);

/**
 * 되물은 도구의 결과로 사용자의 답을 넣는다. 이미 답한 뒤라면 그 답부터 지우고 새로 넣는다.
 * 도구를 쓰기 전에 되물은 대화에는 요청이 없어 그대로 비어 있다.
 */
export function answerAskUser(messages: BaseMessage[] = [], choice: string): BaseMessage[] {
  const index = messages.findIndex(asks);
  if (index < 0) return [];
  const { tool_calls = [] } = messages[index] as AIMessage;
  return [
    ...messages.slice(0, index + 1),
    ...tool_calls.map(({ id, name }) => {
      const content = name === askUserTool.name ? choice : "사용자에게 먼저 되물어서 실행하지 않았다. 여전히 필요하면 다시 부른다.";
      return new ToolMessage({ tool_call_id: id!, name, content });
    }),
  ];
}

/** 이번 질문에서 사용자에게 되물어 답을 받은 결과가 messages에 있는지 */
export const hasAskUser = (messages: BaseMessage[]) => messages.some(asks);
