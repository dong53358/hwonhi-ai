import { z } from "zod";
import { getChat } from "@/server/agent/chat";
import { respondToChat } from "@/server/chat-response";
import { MAX_QUESTION_LENGTH } from "@/shared/chat";

const Body = z.object({ threadId: z.uuid(), choice: z.string().trim().min(1).max(MAX_QUESTION_LENGTH) });

export async function POST(request: Request) {
  return respondToChat(request, Body, ({ threadId, choice }, listeners) => getChat().choose(threadId, choice, listeners));
}
