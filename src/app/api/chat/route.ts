import { z } from "zod";
import { getSupport } from "@/server/agent/support";
import { respondToChat } from "@/server/chat-response";
import { MAX_QUESTION_LENGTH } from "@/shared/chat";

const Body = z.object({
  threadId: z.uuid(),
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
  rewind: z.object({ checkpointId: z.uuid().nullable() }).optional(),
});

export async function POST(request: Request) {
  return respondToChat(request, Body, ({ threadId, question, rewind }) =>
    getSupport().ask(threadId, question, rewind),
  );
}
